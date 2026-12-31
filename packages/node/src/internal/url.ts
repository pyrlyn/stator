// `file:` URLs and paths, as `url.pathToFileURL` and `url.fileURLToPath` convert them
// (Node v26.7.0 lib/internal/url.js). POSIX and Windows each follow that platform's rules.
// Only what `node:url`, `node:module` and `import.meta.url` need. The path of a URL goes through
// the URL parser's steps; its host is only lower-cased, so an internationalized name, an IPv4
// shorthand, a percent-encoded host and a port or user (which Node refuses) are not normalized.

import { bytesToUtf8, utf8ToBytes } from 'std/encoding';
import { platform } from 'std/os';
import { NodeError } from './errors.ts';

const HEX = '0123456789ABCDEF';

/** Characters `pathToFileURL` percent-encodes besides every non-ASCII one and the controls. */
const ENCODED = ' "\\#%<>?[]^`{|}~';

function percentByte(byte: number): string {
  return `%${HEX.charAt(byte >> 4)}${HEX.charAt(byte & 15)}`;
}

function encodePath(path: string): string {
  let out = '';
  for (const char of path) {
    const code = char.codePointAt(0) ?? 0;
    if (code > 126 || code < 32 || ENCODED.includes(char)) {
      for (const byte of utf8ToBytes(char)) out += percentByte(byte);
    } else {
      out += char;
    }
  }
  return out;
}

/** `url.pathToFileURL(path).href` for an absolute POSIX path. */
export function pathToFileHref(path: string): string {
  return `file://${encodePath(path)}`;
}

/** What `path.win32.resolve` tells apart in a path whose separators are all `/`. */
interface WindowsPath {
  /** `C:`, `//server/share`, or '' for a path without either. */
  readonly device: string;
  readonly rooted: boolean;
  readonly tail: string;
}

function windowsParts(path: string): WindowsPath {
  if (isDriveLetter(path.slice(0, 2))) {
    return { device: path.slice(0, 2), rooted: path.charAt(2) === '/', tail: path.slice(2) };
  }
  if (!path.startsWith('/')) return { device: '', rooted: false, tail: path };
  if (path.startsWith('//')) {
    const named = path.split('/').filter((segment) => segment !== '');
    const server = named[0] ?? '';
    const share = named[1] ?? '';
    // Three slashes name no server, and a server without a share is an ordinary folder.
    if (path.charAt(2) !== '/' && share !== '') {
      const device = server === '.' || server === '?' ? `//${server}` : `//${server}/${share}`;
      const rest = named.slice(device === `//${server}` ? 1 : 2).join('/');
      return { device, rooted: true, tail: path.endsWith('/') ? `${rest}/` : rest };
    }
  }
  return { device: '', rooted: true, tail: path };
}

/** `path.win32.resolve(path)` with `/` for every separator. `cwd` stands in for the per-drive
 * working directory Windows keeps: `C:x` starts at the root of `C:` when `cwd` is elsewhere. */
function windowsResolve(path: string, cwd: string): string {
  const { device, rooted, tail } = windowsParts(path);
  let base = '';
  let root = device;
  if (device === '' || !rooted) {
    const current = windowsParts(cwd.split('\\').join('/'));
    if (device === '') root = current.device;
    if (!rooted && root.toLowerCase() === current.device.toLowerCase()) base = current.tail;
  }
  const kept: string[] = [];
  for (const segment of `${base}/${tail}`.split('/')) {
    if (segment === '..') kept.pop();
    else if (segment !== '' && segment !== '.') kept.push(segment);
  }
  return `${root}/${kept.join('/')}`;
}

/** `url.pathToFileURL(path).href` on Windows: a drive path resolved against `cwd`, or a UNC path,
 * whose server becomes the host. */
export function windowsPathToFileHref(path: string, cwd: string): string {
  const slashed = path.split('\\').join('/');
  // Two backslashes make a UNC path as it stands; the URL parser drops its dot segments.
  let resolved = path.startsWith('\\\\') ? slashed : windowsResolve(slashed, cwd);
  if (!resolved.startsWith('//')) {
    if (slashed.endsWith('/') && !resolved.endsWith('/')) resolved += '/';
    return `file://${normalizePath(encodePath(resolved))}`;
  }
  const start = resolved.startsWith('//?/UNC/') ? '//?/UNC/'.length : '//'.length;
  const end = resolved.indexOf('/', start);
  if (end === -1 || end === 2) {
    const reason = end === 2 ? 'Empty UNC servername' : 'Missing UNC resource path';
    const received = resolved.split('/').join('\\\\');
    throw new NodeError(
      'TypeError',
      'ERR_INVALID_ARG_VALUE',
      `The argument 'path' ${reason}. Received '${received}'`,
    );
  }
  // `\\?\C:\x` is a drive path under the longer length limit, not a server named `?`.
  const server = resolved.slice(start, end).toLowerCase();
  const host = server === '?' || server === 'localhost' ? '' : server;
  return `file://${host}${normalizePath(encodePath(resolved.slice(end)))}`;
}

function hexValue(char: string): number {
  return char.length === 1 ? HEX.indexOf(char.toUpperCase()) : -1;
}

function schemePrefix(href: string): string | undefined {
  const colon = href.indexOf(':');
  if (colon <= 0) return undefined;
  const scheme = href.slice(0, colon);
  for (let i = 0; i < scheme.length; i += 1) {
    const code = scheme.charCodeAt(i);
    const alpha = (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
    const extra =
      i > 0 && ((code >= 48 && code <= 57) || code === 43 || code === 45 || code === 46);
    if (!alpha && !extra) return undefined;
  }
  return scheme.toLowerCase();
}

/** Drop `?query` and `#fragment` the way a URL parser does, at the first `?` or `#`. */
function withoutQueryOrFragment(href: string): string {
  let end = href.length;
  const query = href.indexOf('?');
  const fragment = href.indexOf('#');
  if (query !== -1 && query < end) end = query;
  if (fragment !== -1 && fragment < end) end = fragment;
  return href.slice(0, end);
}

/** What the URL parser drops before it reads anything: controls and spaces at both ends, and
 * every tab and newline. */
function trimUrl(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && text.charCodeAt(start) <= 32) start += 1;
  while (end > start && text.charCodeAt(end - 1) <= 32) end -= 1;
  let out = '';
  for (const char of text.slice(start, end)) {
    if (char !== '\t' && char !== '\n' && char !== '\r') out += char;
  }
  return out;
}

/** The host and the path of a `file:` URL, `localhost` being no host. */
function fileParts(url: string): { host: string; path: string } {
  const href = trimUrl(url);
  const scheme = schemePrefix(href);
  if (scheme === undefined) {
    throw new NodeError('TypeError', 'ERR_INVALID_URL', 'Invalid URL');
  }
  if (scheme !== 'file') {
    throw new NodeError('TypeError', 'ERR_INVALID_URL_SCHEME', 'The URL must be of scheme file');
  }
  // A backslash separates like a slash. Without two of them there is no host, and a path that
  // does not start with one starts at the root, there being no base URL.
  const after = withoutQueryOrFragment(href).slice('file:'.length).split('\\').join('/');
  if (!after.startsWith('//')) return { host: '', path: normalizePath(after) };
  const slash = after.indexOf('/', 2);
  const host = (slash === -1 ? after.slice(2) : after.slice(2, slash)).toLowerCase();
  // `file://C:/x`: a drive where the host would be is the first segment of the path.
  if (isDriveLetter(host.replace('|', ':')))
    return { host: '', path: normalizePath(after.slice(2)) };
  return {
    host: host === 'localhost' ? '' : host,
    path: normalizePath(slash === -1 ? '' : after.slice(slash)),
  };
}

/** `C:`, the one first segment a `..` never removes from a `file:` URL's path. */
function isDriveLetter(segment: string): boolean {
  if (segment.length !== 2 || segment.charAt(1) !== ':') return false;
  const letter = segment.charCodeAt(0) | 32;
  return letter >= 97 && letter <= 122;
}

/** The path as the URL parser leaves it. `.` and `..` segments go (`%2e` counts as a dot), so
 * `file:///a/b/../c` is `/a/c`; a dot segment at the end leaves a trailing slash. A first segment
 * `C|` is the drive `C:`. */
function normalizePath(path: string): string {
  const segments = (path.startsWith('/') ? path.slice(1) : path).split('/');
  const kept: string[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i] ?? '';
    const lower = segment.toLowerCase();
    const last = i === segments.length - 1;
    if (lower === '..' || lower === '.%2e' || lower === '%2e.' || lower === '%2e%2e') {
      if (kept.length > 0 && !(kept.length === 1 && isDriveLetter(kept[0] ?? ''))) kept.pop();
      if (last) kept.push('');
    } else if (lower === '.' || lower === '%2e') {
      if (last) kept.push('');
    } else {
      const drive = segment.replace('|', ':');
      kept.push(kept.length === 0 && isDriveLetter(drive) ? drive : segment);
    }
  }
  return `/${kept.join('/')}`;
}

function encodedSlash(path: string, backslash: boolean): boolean {
  let at = 0;
  while (at < path.length) {
    if (path.charAt(at) === '%') {
      const third = path.charAt(at + 2).toLowerCase();
      const second = path.charAt(at + 1);
      if (second === '2' && third === 'f') return true;
      if (backslash && second === '5' && third === 'c') return true;
    }
    at += 1;
  }
  return false;
}

/** A Windows `file:` URL: a drive path, or a UNC path when there is a host. */
function windowsFilePath(host: string, path: string): string {
  if (encodedSlash(path, true)) {
    throw new NodeError(
      'TypeError',
      'ERR_INVALID_FILE_URL_PATH',
      'File URL path must not include encoded \\ or / characters',
    );
  }
  const decoded = decodePercentPath(path.split('/').join('\\'));
  if (host !== '') return `\\\\${host}${decoded}`;
  const letter = decoded.charCodeAt(1) | 32;
  if (letter < 97 || letter > 122 || decoded.charAt(2) !== ':') {
    throw new NodeError('TypeError', 'ERR_INVALID_FILE_URL_PATH', 'File URL path must be absolute');
  }
  return decoded.slice(1);
}

/** `url.fileURLToPath(href)` for a `file:` URL, by the host platform's rules unless `windows`
 * chooses them, as Node's option of that name does. */
export function fileHrefToPath(href: string, windows: boolean = platform() === 'win32'): string {
  const { host, path } = fileParts(href);
  if (windows) return windowsFilePath(host, path);
  if (host !== '') {
    throw new NodeError(
      'TypeError',
      'ERR_INVALID_FILE_URL_HOST',
      `File URL host must be "localhost" or empty on ${platform()}`,
    );
  }
  if (encodedSlash(path, false)) {
    throw new NodeError(
      'TypeError',
      'ERR_INVALID_FILE_URL_PATH',
      'File URL path must not include encoded / characters',
    );
  }
  return decodePercentPath(path);
}

function malformed(): Error {
  const error = new Error('URI malformed');
  error.name = 'URIError';
  return error;
}

/** `decodeURIComponent`, except that a lone surrogate is U+FFFD, as the URL parser makes it. */
function decodePercentPath(path: string): string {
  const bytes: number[] = [];
  let at = 0;
  while (at < path.length) {
    if (path.charAt(at) === '%') {
      const high = hexValue(path.charAt(at + 1));
      const low = high === -1 ? -1 : hexValue(path.charAt(at + 2));
      if (low === -1) throw malformed();
      bytes.push(high * 16 + low);
      at += 3;
      continue;
    }
    // A raw character is a whole code point: a high surrogate takes its partner along.
    const unit = path.charCodeAt(at);
    const width = unit >= 0xd800 && unit <= 0xdbff ? 2 : 1;
    for (const byte of utf8ToBytes(path.slice(at, at + width))) bytes.push(byte);
    at += width;
  }
  // Decoding replaces what is not UTF-8, so only bytes that were come back unchanged.
  const text = bytesToUtf8(new Uint8Array(bytes));
  const again = utf8ToBytes(text);
  if (again.length !== bytes.length) throw malformed();
  for (let i = 0; i < bytes.length; i += 1) if (again[i] !== bytes[i]) throw malformed();
  return text;
}
