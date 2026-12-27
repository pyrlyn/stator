// `file:` URLs and paths, as `url.pathToFileURL` and `url.fileURLToPath` convert them
// (Node v26.7.0 lib/internal/url.js). POSIX and Windows each follow that platform's rules.
// Only what `node:module` and `import.meta.url` need; the `node:url` module is T11.6's.

import { bytesToUtf8, utf8ToBytes } from 'std/encoding';
import { platform } from 'std/os';
import { NodeError } from './errors.ts';

const HEX = '0123456789ABCDEF';

/** Characters `pathToFileURL` percent-encodes besides every non-ASCII one and the controls. */
const ENCODED = ' "\\#%<>?[]^`{|}~';

function percentByte(byte: number): string {
  return `%${HEX.charAt(byte >> 4)}${HEX.charAt(byte & 15)}`;
}

/** `url.pathToFileURL(path).href` for an absolute POSIX path. */
export function pathToFileHref(path: string): string {
  let out = 'file://';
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

function fileParts(href: string): { host: string; path: string } {
  const scheme = schemePrefix(href);
  if (scheme === undefined) {
    throw new NodeError('TypeError', 'ERR_INVALID_URL', 'Invalid URL');
  }
  if (scheme !== 'file') {
    throw new NodeError('TypeError', 'ERR_INVALID_URL_SCHEME', 'The URL must be of scheme file');
  }
  const cut = withoutQueryOrFragment(href);
  const after =
    cut.slice(0, 7).toLowerCase() === 'file://'
      ? cut.slice('file://'.length)
      : cut.slice('file:'.length);
  const slash = after.indexOf('/');
  return {
    host: slash === -1 ? after : after.slice(0, slash),
    path: slash === -1 ? '' : removeDotSegments(after.slice(slash)),
  };
}

/** `C:`, the one first segment a `..` never removes from a `file:` URL's path. */
function isDriveLetter(segment: string): boolean {
  if (segment.length !== 2 || segment.charAt(1) !== ':') return false;
  const letter = segment.charCodeAt(0) | 32;
  return letter >= 97 && letter <= 122;
}

/** Drops `.` and `..` segments the way the URL parser does (`%2e` counts as a dot), so
 * `file:///a/b/../c` is `/a/c`. A dot segment at the end leaves a trailing slash. */
function removeDotSegments(path: string): string {
  const segments = path.slice(1).split('/');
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
      kept.push(segment);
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

/** A Windows `file:` URL: a drive path, or a UNC path when the host is not localhost. */
function windowsFilePath(host: string, path: string): string {
  if (encodedSlash(path, true)) {
    throw new NodeError(
      'TypeError',
      'ERR_INVALID_FILE_URL_PATH',
      'File URL path must not include encoded \\ or / characters',
    );
  }
  const decoded = decodePercentPath(path.split('/').join('\\'));
  if (host !== '' && host.toLowerCase() !== 'localhost') {
    return `\\\\${host.toLowerCase()}${decoded}`;
  }
  const letter = decoded.charCodeAt(1) | 32;
  if (letter < 97 || letter > 122 || decoded.charAt(2) !== ':') {
    throw new NodeError('TypeError', 'ERR_INVALID_FILE_URL_PATH', 'File URL path must be absolute');
  }
  return decoded.slice(1);
}

/** `url.fileURLToPath(href)` for a `file:` URL, on the host platform. */
export function fileHrefToPath(href: string): string {
  const { host, path } = fileParts(href);
  if (platform() === 'win32') return windowsFilePath(host, path);
  if (host !== '' && host.toLowerCase() !== 'localhost') {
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
  const decoded = decodePercentPath(path);
  return decoded === '' ? '/' : decoded;
}

function decodePercentPath(path: string): string {
  const bytes: number[] = [];
  let at = 0;
  while (at < path.length) {
    if (path.charAt(at) === '%') {
      const high = hexValue(path.charAt(at + 1));
      const low = high === -1 ? -1 : hexValue(path.charAt(at + 2));
      if (low === -1) {
        const error = new Error('URI malformed');
        error.name = 'URIError';
        throw error;
      }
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
  return bytesToUtf8(new Uint8Array(bytes));
}
