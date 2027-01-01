import { submit } from './internal/thread.ts';
// Paths resolve against the process working directory. Promise twins submit synchronous
// operations to reusable OS workers so the main microtask drain stays responsive.

import { jsrtStdResult, type CString } from './native/core.js';
// Two lists: the calls that change a tree, and the calls that read one or move bytes.
import {
  jsrtStdFsAccess,
  jsrtStdFsChmod,
  jsrtStdFsMkdir,
  jsrtStdFsRename,
  jsrtStdFsRmdir,
  jsrtStdFsSymlink,
  jsrtStdFsUnlink,
  jsrtStdFsUtimes,
} from './native/fs.js';
import {
  jsrtStdFsClose,
  jsrtStdFsExists,
  jsrtStdFsLstat,
  jsrtStdFsOpen,
  jsrtStdFsRead,
  jsrtStdFsReadBytes,
  jsrtStdFsReadBytesTake,
  jsrtStdFsReaddir,
  jsrtStdFsReaddirCount,
  jsrtStdFsReaddirName,
  jsrtStdFsReadText,
  jsrtStdFsRealpath,
  jsrtStdFsStat,
  jsrtStdFsStatKind,
  jsrtStdFsStatMtimeMs,
  jsrtStdFsStatSize,
  jsrtStdFsWrite,
  jsrtStdFsWriteText,
} from './native/fs.js';
import { __stdError, __stdFailure, __stdQuote } from './internal/error.ts';
import { __stdReadAnswer, __stdReadView } from './internal/read.ts';
import { __stdStrings } from './internal/strings.ts';

/** What `stat` (symbolic links followed) and `lstat` (not followed) report about a path. A class
 * rather than an interface: a class instance has a fixed layout and compiles static, where an
 * object literal typed by an interface is a dynamic object (docs/SUBSET.md). Programs get one
 * from `stat` or `lstat`, never `new`. */
export class Stat {
  readonly size: number;
  readonly isFile: boolean;
  readonly isDirectory: boolean;
  /** True only for an answer of `lstat`. */
  readonly isSymbolicLink: boolean;
  /** Last modification, whole milliseconds since the Unix epoch. */
  readonly mtimeMs: number;

  constructor(size: number, kind: number, mtimeMs: number) {
    this.size = size;
    this.isFile = kind === 1;
    this.isDirectory = kind === 2;
    this.isSymbolicLink = kind === 3;
    this.mtimeMs = mtimeMs;
  }
}

/** A string argument as the backing takes it: a C string, which a NUL would end early. A path
 * cut there names another file (`'a.txt\u0000.png'` would open `a.txt`), so a NUL anywhere in
 * a path or a flag string is EINVAL, never truncated. Node refuses both too
 * (ERR_INVALID_ARG_VALUE). */
function __stdFsArg(name: string, path: string, text: string): CString {
  if (text.includes('\u0000')) {
    throw __stdError(`std/fs.${name}`, __stdQuote(path), 'EINVAL');
  }
  return text as CString;
}

/** The file's contents decoded as UTF-8 (an invalid sequence becomes U+FFFD). A NUL byte ends the
 * text: the C-string boundary truncates there (docs/FFI.md §3); `readBytes` carries every byte. */
export function readText(path: string): string {
  if (jsrtStdFsReadText(__stdFsArg('readText', path, path)) !== 0) {
    throw __stdFailure('std/fs.readText', __stdQuote(path));
  }
  return jsrtStdResult();
}

/** Creates or truncates the file and writes `text` as UTF-8. */
export function writeText(path: string, text: string): void {
  if (jsrtStdFsWriteText(__stdFsArg('writeText', path, path), text as CString) !== 0) {
    throw __stdFailure('std/fs.writeText', __stdQuote(path));
  }
}

export function stat(path: string): Stat {
  if (jsrtStdFsStat(__stdFsArg('stat', path, path)) !== 0) {
    throw __stdFailure('std/fs.stat', __stdQuote(path));
  }
  return __stdStat();
}

/** `stat` of the path itself: a symbolic link is described, not followed. */
export function lstat(path: string): Stat {
  if (jsrtStdFsLstat(__stdFsArg('lstat', path, path)) !== 0) {
    throw __stdFailure('std/fs.lstat', __stdQuote(path));
  }
  return __stdStat();
}

/** The fields the last successful `stat` or `lstat` of this thread parked. */
function __stdStat(): Stat {
  return new Stat(jsrtStdFsStatSize(), jsrtStdFsStatKind(), jsrtStdFsStatMtimeMs());
}

/** Creates one directory; its parent must exist, and an existing path is EEXIST. */
export function mkdir(path: string): void {
  if (jsrtStdFsMkdir(__stdFsArg('mkdir', path, path)) !== 0) {
    throw __stdFailure('std/fs.mkdir', __stdQuote(path));
  }
}

/** Removes a file (not a directory). */
export function unlink(path: string): void {
  if (jsrtStdFsUnlink(__stdFsArg('unlink', path, path)) !== 0) {
    throw __stdFailure('std/fs.unlink', __stdQuote(path));
  }
}

/** Removes an empty directory; a non-empty one is ENOTEMPTY. */
export function rmdir(path: string): void {
  if (jsrtStdFsRmdir(__stdFsArg('rmdir', path, path)) !== 0) {
    throw __stdFailure('std/fs.rmdir', __stdQuote(path));
  }
}

/** Moves `from` to `to`, replacing a file already there. */
export function rename(from: string, to: string): void {
  if (jsrtStdFsRename(__stdFsArg('rename', from, from), __stdFsArg('rename', from, to)) !== 0) {
    throw __stdFailure('std/fs.rename', __stdQuote(from));
  }
}

/** Makes `path` a symbolic link to `target`, which need not exist. */
export function symlink(target: string, path: string): void {
  if (
    jsrtStdFsSymlink(__stdFsArg('symlink', path, target), __stdFsArg('symlink', path, path)) !== 0
  ) {
    throw __stdFailure('std/fs.symlink', __stdQuote(path));
  }
}

/** Sets the permission bits (`0o7777` at most, else EINVAL), symbolic links followed. */
export function chmod(path: string, mode: number): void {
  if (jsrtStdFsChmod(__stdFsArg('chmod', path, path), mode) !== 0) {
    throw __stdFailure('std/fs.chmod', __stdQuote(path));
  }
}

/** Returns when the process may use `path` as `mode` asks: 0 that it exists, 4 read, 2 write,
 * 1 execute, or a sum of them. Otherwise throws the reason. */
export function access(path: string, mode: number = 0): void {
  if (jsrtStdFsAccess(__stdFsArg('access', path, path), mode) !== 0) {
    throw __stdFailure('std/fs.access', __stdQuote(path));
  }
}

/** The file's contents, every byte. */
export function readBytes(path: string): Uint8Array {
  // The size is known only once the file is read, so the backing parks the bytes and answers
  // their count; the second call copies them into a view of that size and frees them.
  const count = jsrtStdFsReadBytes(__stdFsArg('readBytes', path, path));
  if (count < 0) {
    throw __stdFailure('std/fs.readBytes', __stdQuote(path));
  }
  const out = new Uint8Array(count);
  jsrtStdFsReadBytesTake(out);
  return out;
}

/** Whether `path` names anything (symbolic links followed); false, never an error, otherwise. */
export function exists(path: string): boolean {
  // Node's `existsSync` answers false for a path holding a NUL; it names no file.
  return !path.includes('\u0000') && jsrtStdFsExists(path as CString) === 1;
}

/** The canonical absolute path: symbolic links, `.` and `..` resolved. The path must exist. */
export function realpath(path: string): string {
  if (jsrtStdFsRealpath(__stdFsArg('realpath', path, path)) !== 0) {
    throw __stdFailure('std/fs.realpath', __stdQuote(path));
  }
  return jsrtStdResult();
}

/** Sets the access and modification times, in milliseconds since the Unix epoch (Node's
 * `utimesSync` takes seconds). A time outside a `Date`'s range is EINVAL. */
export function utimes(path: string, atimeMs: number, mtimeMs: number): void {
  if (jsrtStdFsUtimes(__stdFsArg('utimes', path, path), atimeMs, mtimeMs) !== 0) {
    throw __stdFailure('std/fs.utimes', __stdQuote(path));
  }
}

/** The directory's entry names, without `.` and `..`, in byte order. */
export function readdir(path: string): string[] {
  if (jsrtStdFsReaddir(__stdFsArg('readdir', path, path)) !== 0) {
    throw __stdFailure('std/fs.readdir', __stdQuote(path));
  }
  return __stdStrings(jsrtStdFsReaddirCount(), (i: number): string => jsrtStdFsReaddirName(i));
}

/** Opens `path` and answers its descriptor, which the program owns until `close` — nothing
 * closes it for you. `flags` is one of Node's flag strings (`'r'`, `'r+'`, `'w'`, `'wx'`, `'w+'`,
 * `'a'`, `'a+'`, …; any other is EINVAL); a created file gets mode 0666 before the umask. */
export function open(path: string, flags: string = 'r'): number {
  const fd = jsrtStdFsOpen(__stdFsArg('open', path, path), __stdFsArg('open', path, flags));
  if (fd < 0) {
    throw __stdFailure('std/fs.open', __stdQuote(path));
  }
  return fd;
}

/** Closes a descriptor `open` answered; closing one twice is EBADF. */
export function close(fd: number): void {
  if (jsrtStdFsClose(fd) !== 0) {
    throw __stdFailure('std/fs.close', `${fd}`);
  }
}

/** One read of at most `length` bytes (and at most 1 MiB) at `position`, or at the descriptor's
 * own position, which then advances, when `position` is -1. An empty answer is end of file. */
export function read(fd: number, length: number, position: number = -1): Uint8Array {
  const into = __stdReadView(length);
  const count = jsrtStdFsRead(fd, length, position, into);
  if (count < 0) {
    throw __stdFailure('std/fs.read', `${fd}`);
  }
  return __stdReadAnswer(into, count);
}

/** Writes all of `data` at `position`, or at the descriptor's own position when it is -1, and
 * answers the byte count. */
export function write(fd: number, data: Uint8Array, position: number = -1): number {
  if (jsrtStdFsWrite(fd, position, data) !== 0) {
    throw __stdFailure('std/fs.write', `${fd}`);
  }
  return data.length;
}

/** Captures a path before starting a worker; the function itself stays ordinary TypeScript. */
function pathTask<T>(operation: (path: string) => T): (path: string) => Promise<T> {
  return (path: string) => submit(() => operation(path));
}

export const readTextAsync = pathTask(readText);
export const statAsync = pathTask(stat);
export const mkdirAsync = pathTask(mkdir);
export const unlinkAsync = pathTask(unlink);
export const rmdirAsync = pathTask(rmdir);

export function writeTextAsync(path: string, text: string): Promise<void> {
  return submit(() => writeText(path, text));
}
