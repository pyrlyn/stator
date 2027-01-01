// What `node:fs` exports (`../fs.ts` re-exports it, and its default export is this module's
// namespace, as Node's is its exports object): a synchronous subset, the members `tsc` and command
// line tools call (plan.md §11c T11.6, docs/NODE.md), over `std/fs`. Failures throw Node's system
// error (`system-error.ts`): the same code,
// syscall, path and message the pinned Node v26.7.0 gives. Gaps, each a subset or `std` limit:
// - a path is a `string` (no `Buffer` or `URL`), and a flag is a string (no `O_*` number);
// - `readdirSync` answers names in byte order, where Node answers the OS's order;
// - `constants` has no `O_*` creation flags, which only a numeric flag could use;
// - `rmSync` ignores `maxRetries` and `retryDelay`, and a failure below the top names `unlink`,
//   `rmdir` or `scandir` rather than Node's `rm`;
// - `Stats` carries `size`, `mtimeMs` and `mtime` only, in whole milliseconds;
// - `watch`, `watchFile` and `unwatchFile` need the event loop (N2) and have not landed.

import { cwd } from 'std/env';
import {
  access,
  chmod,
  close,
  exists,
  lstat,
  mkdir,
  open,
  read,
  readBytes,
  readdir,
  realpath,
  rename,
  rmdir,
  type Stat,
  stat,
  symlink,
  unlink,
  utimes,
  write,
} from 'std/fs';
import { Buffer, checkedInteger } from './buffer.ts';
import { decodeBytes, encodeText, invalidEncoding, normalizeEncoding } from './encoding.ts';
import { isInteger, NodeError, outOfRange } from './errors.ts';
import { stdCode, SystemError, TwoPathError } from './system-error.ts';
import { basename, dirname, join, resolve } from '../path.ts';

/** The error Node throws for a failed `syscall` on `path`, from the `std` failure behind it. */
function failure(error: unknown, syscall: string, path: string | undefined): SystemError {
  return new SystemError(stdCode(error), syscall, path);
}

/** The canonical encoding an option names, or `undefined` for none (bytes). */
function encodingOf(options: string | EncodingOptions | undefined): string | undefined {
  const named = typeof options === 'string' ? options : options?.encoding;
  if (named === undefined || named === null) return undefined;
  const encoding = normalizeEncoding(named);
  if (encoding === undefined) throw invalidEncoding(named);
  return encoding;
}

export interface EncodingOptions {
  readonly encoding?: string | null;
  readonly flag?: string;
}

export interface WriteFileOptions {
  readonly encoding?: string | null;
  readonly flag?: string;
  readonly mode?: number;
}

export interface StatOptions {
  readonly throwIfNoEntry?: boolean;
}

export interface MkdirOptions {
  readonly recursive?: boolean;
  readonly mode?: number;
}

export interface RmOptions {
  readonly force?: boolean;
  readonly recursive?: boolean;
  readonly maxRetries?: number;
  readonly retryDelay?: number;
}

export interface ReadOptions {
  readonly offset?: number;
  readonly length?: number;
  readonly position?: number | null;
}

/** What `accessSync` and `chmodSync` take, and the bits of a file's mode. */
export const constants = {
  F_OK: 0,
  R_OK: 4,
  W_OK: 2,
  X_OK: 1,
  O_RDONLY: 0,
  O_WRONLY: 1,
  O_RDWR: 2,
  S_IFMT: 0o170000,
  S_IFREG: 0o100000,
  S_IFDIR: 0o040000,
  S_IFCHR: 0o020000,
  S_IFBLK: 0o060000,
  S_IFIFO: 0o010000,
  S_IFLNK: 0o120000,
  S_IFSOCK: 0o140000,
  S_IRWXU: 0o700,
  S_IRUSR: 0o400,
  S_IWUSR: 0o200,
  S_IXUSR: 0o100,
  S_IRWXG: 0o070,
  S_IRGRP: 0o040,
  S_IWGRP: 0o020,
  S_IXGRP: 0o010,
  S_IRWXO: 0o007,
  S_IROTH: 0o004,
  S_IWOTH: 0o002,
  S_IXOTH: 0o001,
  COPYFILE_EXCL: 1,
  COPYFILE_FICLONE: 2,
  COPYFILE_FICLONE_FORCE: 4,
};

export interface ReaddirOptions {
  readonly encoding?: string | null;
  readonly withFileTypes?: boolean;
}

/** What `statSync` (symbolic links followed) and `lstatSync` (not followed) answer. */
export class Stats {
  readonly size: number;
  readonly mtimeMs: number;
  private readonly kind: number;

  constructor(size: number, kind: number, mtimeMs: number) {
    this.size = size;
    this.kind = kind;
    this.mtimeMs = mtimeMs;
  }

  get mtime(): Date {
    return new Date(this.mtimeMs);
  }

  isFile(): boolean {
    return this.kind === 1;
  }

  isDirectory(): boolean {
    return this.kind === 2;
  }

  isSymbolicLink(): boolean {
    return this.kind === 3;
  }
}

/** One directory entry, as `readdirSync(path, { withFileTypes: true })` answers it. */
export class Dirent {
  readonly name: string;
  readonly parentPath: string;
  private readonly kind: number;

  constructor(name: string, parentPath: string, kind: number) {
    this.name = name;
    this.parentPath = parentPath;
    this.kind = kind;
  }

  isFile(): boolean {
    return this.kind === 1;
  }

  isDirectory(): boolean {
    return this.kind === 2;
  }

  isSymbolicLink(): boolean {
    return this.kind === 3;
  }
}

/** 1 for a file, 2 for a directory, 3 for a symbolic link, 0 for anything else. */
function kindOf(found: Stat): number {
  return found.isFile ? 1 : found.isDirectory ? 2 : found.isSymbolicLink ? 3 : 0;
}

/** The kind of a directory's entry, itself and not what it links to; 0 when it is gone. */
function entryKind(path: string): number {
  try {
    return kindOf(lstat(path));
  } catch {
    return 0;
  }
}

export function existsSync(path: string): boolean {
  return exists(path);
}

export function readFileSync(path: string): Buffer;
export function readFileSync(path: string, options: string | EncodingOptions): string;
export function readFileSync(path: string, options?: string | EncodingOptions): string | Buffer {
  const encoding = encodingOf(options);
  let bytes: Uint8Array;
  try {
    bytes = readBytes(path);
  } catch (error) {
    const code = stdCode(error);
    throw code === 'EISDIR'
      ? new SystemError(code, 'read', undefined)
      : new SystemError(code, 'open', path);
  }
  return encoding === undefined ? Buffer.copyBytesFrom(bytes) : decodeBytes(bytes, encoding);
}

export function writeFileSync(
  path: string,
  data: string | Uint8Array,
  options?: string | WriteFileOptions,
): void {
  const bytes = typeof data === 'string' ? encodeText(data, encodingOf(options) ?? 'utf8') : data;
  const flag = typeof options === 'string' ? undefined : options?.flag;
  const fd = openSync(path, flag ?? 'w');
  try {
    writeSync(fd, bytes);
  } finally {
    closeSync(fd);
  }
}

/** `writeFileSync` at the end of the file. */
export function appendFileSync(
  path: string,
  data: string | Uint8Array,
  options?: string | WriteFileOptions,
): void {
  const named = typeof options === 'string' ? options : options?.encoding;
  const flag = typeof options === 'string' ? undefined : options?.flag;
  writeFileSync(path, data, { encoding: named ?? null, flag: flag ?? 'a' });
}

export function statSync(path: string): Stats;
export function statSync(path: string, options: StatOptions): Stats | undefined;
export function statSync(path: string, options?: StatOptions): Stats | undefined {
  return statOf(path, 'stat', options);
}

export function lstatSync(path: string): Stats;
export function lstatSync(path: string, options: StatOptions): Stats | undefined;
export function lstatSync(path: string, options?: StatOptions): Stats | undefined {
  return statOf(path, 'lstat', options);
}

function statOf(path: string, syscall: string, options?: StatOptions): Stats | undefined {
  try {
    const found = syscall === 'lstat' ? lstat(path) : stat(path);
    return new Stats(found.size, kindOf(found), found.mtimeMs);
  } catch (error) {
    const code = stdCode(error);
    if (options?.throwIfNoEntry === false && (code === 'ENOENT' || code === 'ENOTDIR')) {
      return undefined;
    }
    throw new SystemError(code, syscall, path);
  }
}

/** Returns when the process may use `path` as `mode` asks (`constants.R_OK`, …). */
export function accessSync(path: string, mode: number = constants.F_OK): void {
  if (!isInteger(mode) || mode < 0 || mode > 7) {
    throw new NodeError('RangeError', 'ERR_OUT_OF_RANGE', 'mode is out of range: >= 0 && <= 7');
  }
  try {
    access(path, mode);
  } catch (error) {
    throw failure(error, 'access', path);
  }
}

/** A mode as a number: an octal string is read as one. */
function modeBits(mode: number | string): number {
  const most = 0xffffffff;
  if (typeof mode === 'number') {
    if (!isInteger(mode)) throw outOfRange('mode', 'an integer', `${mode}`);
    if (mode < 0 || mode > most) throw outOfRange('mode', `>= 0 && <= ${most}`, `${mode}`);
    return mode;
  }
  let bits = 0;
  for (const digit of mode) {
    if (digit < '0' || digit > '7') {
      bits = -1;
      break;
    }
    bits = bits * 8 + digit.charCodeAt(0) - 48;
  }
  if (bits < 0 || bits > most || mode === '') {
    throw new NodeError(
      'TypeError',
      'ERR_INVALID_ARG_VALUE',
      `The argument 'mode' must be a 32-bit unsigned integer or an octal string. Received '${mode}'`,
    );
  }
  return bits;
}

/** Sets the permission bits. The kernel ignores a bit above `0o7777`, so those are dropped. */
export function chmodSync(path: string, mode: number | string): void {
  const bits = modeBits(mode) & 0o7777;
  try {
    chmod(path, bits);
  } catch (error) {
    throw failure(error, 'chmod', path);
  }
}

/** Moves `oldPath` to `newPath`, replacing a file already there. */
export function renameSync(oldPath: string, newPath: string): void {
  try {
    rename(oldPath, newPath);
  } catch (error) {
    throw new TwoPathError(stdCode(error), 'rename', oldPath, newPath);
  }
}

/** Creates `path`; with `recursive`, its missing parents too, answering the first directory it
 * created (`undefined` when there was none). */
export function mkdirSync(path: string, options?: number | MkdirOptions): string | undefined {
  const recursive = typeof options === 'number' ? false : options?.recursive === true;
  if (!recursive) {
    try {
      mkdir(path);
    } catch (error) {
      throw failure(error, 'mkdir', path);
    }
    return undefined;
  }
  const missing: string[] = [];
  let at = path;
  while (!exists(at)) {
    missing.push(at);
    const parent = dirname(at);
    if (parent === at) break;
    at = parent;
  }
  if (missing.length === 0 && !stat(path).isDirectory) {
    throw new SystemError('EEXIST', 'mkdir', path);
  }
  for (let i = missing.length - 1; i >= 0; i--) {
    const dir = missing[i] ?? path;
    try {
      mkdir(dir);
    } catch (error) {
      throw failure(error, 'mkdir', path);
    }
  }
  return missing[missing.length - 1];
}

export function unlinkSync(path: string): void {
  try {
    unlink(path);
  } catch (error) {
    throw failure(error, 'unlink', path);
  }
}

export function readdirSync(path: string, options: { readonly withFileTypes: true }): Dirent[];
export function readdirSync(path: string, options?: string | ReaddirOptions): string[];
export function readdirSync(path: string, options?: string | ReaddirOptions): string[] | Dirent[] {
  let names: string[];
  try {
    names = readdir(path);
  } catch (error) {
    throw failure(error, 'scandir', path);
  }
  if (typeof options === 'string' || options?.withFileTypes !== true) return names;
  return names.map((name: string): Dirent => new Dirent(name, path, entryKind(join(path, name))));
}

/** Removes an empty directory. */
export function rmdirSync(path: string): void {
  try {
    rmdir(path);
  } catch (error) {
    throw failure(error, 'rmdir', path);
  }
}

/** Makes `path` a symbolic link to `target`. Node's third argument matters on Windows only. */
export function symlinkSync(target: string, path: string, _type?: string | null): void {
  try {
    symlink(target, path);
  } catch (error) {
    throw new TwoPathError(stdCode(error), 'symlink', target, path);
  }
}

/** Removes a file or, with `recursive`, a directory and all it holds. A symbolic link is removed
 * itself: what it names, inside the tree or outside, is never entered. */
export function rmSync(path: string, options?: RmOptions): void {
  let directory: boolean;
  try {
    directory = lstat(path).isDirectory;
  } catch (error) {
    const code = stdCode(error);
    if (options?.force === true && code === 'ENOENT') return;
    throw new SystemError(code, 'lstat', path);
  }
  if (!directory) {
    unlinkSync(path);
  } else if (options?.recursive === true) {
    removeTree(path);
  } else {
    throw new NodeError(
      'SystemError',
      'ERR_FS_EISDIR',
      `Path is a directory: rm returned EISDIR (is a directory) ${path}`,
    );
  }
}

function removeTree(path: string): void {
  // The names are read before the first removal, so the walk never reads a directory it changes.
  for (const name of readdirSync(path)) {
    const entry = `${path}/${name}`;
    if (entryKind(entry) === 2) {
      removeTree(entry);
    } else {
      unlinkSync(entry);
    }
  }
  rmdirSync(path);
}

/** The canonical path. Node walks the path with `lstat`, so a missing component fails there,
 * named by its absolute path. */
export function realpathSync(path: string): string {
  try {
    return realpath(path);
  } catch (error) {
    // Node names the first missing component, spelled from its parent's canonical path (on
    // macOS `/tmp/x` fails as `/private/tmp/x`).
    let missing = resolve(cwd(), path);
    let parent = dirname(missing);
    while (!exists(parent) && parent !== missing) {
      missing = parent;
      parent = dirname(parent);
    }
    const spelled = exists(parent) ? join(realpath(parent), basename(missing)) : missing;
    throw failure(error, 'lstat', spelled);
  }
}

export function openSync(path: string, flags: string = 'r', mode?: number): number {
  if (mode !== undefined && mode < 0) {
    throw new SystemError('EINVAL', 'open', path);
  }
  try {
    return open(path, flags);
  } catch (error) {
    throw failure(error, 'open', path);
  }
}

export function closeSync(fd: number): void {
  try {
    close(fd);
  } catch (error) {
    throw failure(error, 'close', undefined);
  }
}

/** Reads into `buffer` at `offset`, at most `length` bytes, from `position` or (`null`, absent or
 * negative) from the descriptor's own, which advances. Answers the byte count, 0 at the end. */
export function readSync(
  fd: number,
  buffer: Uint8Array,
  offsetOrOptions?: number | ReadOptions | null,
  length?: number,
  position?: number | null,
): number {
  let offset = 0;
  let wanted = length;
  let at = position;
  if (typeof offsetOrOptions === 'number') {
    offset = checkedInteger(offsetOrOptions, 'offset');
  } else if (offsetOrOptions !== undefined && offsetOrOptions !== null) {
    offset = checkedInteger(offsetOrOptions.offset ?? 0, 'offset');
    wanted = offsetOrOptions.length;
    at = offsetOrOptions.position;
  }
  const room = buffer.length - offset;
  const size = wanted ?? room;
  if (size === 0) return 0;
  if (size < 0) throw outOfRange('length', '>= 0', `${size}`);
  if (size > room) throw outOfRange('length', `<= ${room}`, `${size}`);
  let from = at === undefined || at === null || at < 0 ? -1 : at;
  let done = 0;
  try {
    // `std` answers at most 1 MiB a call, where Node asks the kernel once for all of it.
    while (done < size) {
      const asked = Math.min(size - done, 1048576);
      const bytes = read(fd, asked, from);
      buffer.set(bytes, offset + done);
      done += bytes.length;
      if (from >= 0) from += bytes.length;
      if (bytes.length < asked) break;
    }
  } catch (error) {
    throw failure(error, 'read', undefined);
  }
  return done;
}

/** Writes `data` and answers the byte count: a string encoded (`utf8` by default) at
 * `position`, or `length` bytes of a byte array from `offset`. A `null` or absent position
 * writes at the descriptor's own, which advances. */
export function writeSync(
  fd: number,
  data: string | Uint8Array,
  offsetOrPosition?: number | null,
  lengthOrEncoding?: number | string | null,
  position?: number | null,
): number {
  let bytes: Uint8Array;
  let at: number | null | undefined;
  if (typeof data === 'string') {
    const named = typeof lengthOrEncoding === 'string' ? lengthOrEncoding : undefined;
    bytes = encodeText(data, encodingOf(named) ?? 'utf8');
    at = offsetOrPosition;
  } else {
    const offset = offsetOrPosition ?? 0;
    const length = typeof lengthOrEncoding === 'number' ? lengthOrEncoding : data.length - offset;
    bytes = data.subarray(offset, offset + length);
    at = position;
  }
  try {
    return write(fd, bytes, at ?? -1);
  } catch (error) {
    throw failure(error, 'write', undefined);
  }
}

function dateMs(time: Date): number {
  return time.getTime();
}

/** Seconds since the epoch (a number, as Node takes it) or a `Date`, in milliseconds. The `Date`
 * goes through a `Date` parameter: a member call on a `Date` narrowed out of `number | Date` is a
 * dynamic call today, and it panics (STA2006) where the typed call does not. */
function epochMs(time: number | Date): number {
  return typeof time === 'number' ? time * 1000 : dateMs(time);
}

export function utimesSync(path: string, atime: number | Date, mtime: number | Date): void {
  try {
    utimes(path, epochMs(atime), epochMs(mtime));
  } catch (error) {
    throw failure(error, 'utime', path);
  }
}
