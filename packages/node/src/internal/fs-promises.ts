// What `node:fs/promises` exports (`../fs/promises.ts` re-exports it, and its default export is this
// module's namespace): the promise forms of the members `fs.ts` has. Each does its work when it is
// called, in the order the program calls them, and answers a settled promise, so a failure is the
// rejection Node gives (the same system error) and never a throw. Gaps beyond those of `fs.ts`:
// - the work runs on the calling thread, so two calls never overlap and a long read blocks;
// - a path is a `string` (no `FileHandle`, because `open` has not landed).

import { realpath as canonical } from 'std/fs';
import type { Buffer } from './buffer.ts';
import {
  accessSync,
  appendFileSync,
  chmodSync,
  constants,
  type Dirent,
  type EncodingOptions,
  lstatSync,
  mkdirSync,
  type MkdirOptions,
  readFileSync,
  readdirSync,
  type ReaddirOptions,
  renameSync,
  type RmOptions,
  rmdirSync,
  rmSync,
  type Stats,
  statSync,
  symlinkSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
  type WriteFileOptions,
} from './fs.ts';
import { stdCode, SystemError } from './system-error.ts';

export { constants };

export function readFile(path: string): Promise<Buffer>;
export function readFile(path: string, options: string | EncodingOptions): Promise<string>;
export async function readFile(
  path: string,
  options?: string | EncodingOptions,
): Promise<string | Buffer> {
  return options === undefined ? readFileSync(path) : readFileSync(path, options);
}

export async function writeFile(
  path: string,
  data: string | Uint8Array,
  options?: string | WriteFileOptions,
): Promise<void> {
  writeFileSync(path, data, options);
}

export async function appendFile(
  path: string,
  data: string | Uint8Array,
  options?: string | WriteFileOptions,
): Promise<void> {
  appendFileSync(path, data, options);
}

export async function access(path: string, mode: number = constants.F_OK): Promise<void> {
  accessSync(path, mode);
}

export async function stat(path: string): Promise<Stats> {
  return statSync(path);
}

export async function lstat(path: string): Promise<Stats> {
  return lstatSync(path);
}

export async function mkdir(
  path: string,
  options?: number | MkdirOptions,
): Promise<string | undefined> {
  return mkdirSync(path, options);
}

export function readdir(path: string, options: { readonly withFileTypes: true }): Promise<Dirent[]>;
export function readdir(path: string, options?: string | ReaddirOptions): Promise<string[]>;
export async function readdir(
  path: string,
  options?: string | ReaddirOptions,
): Promise<string[] | Dirent[]> {
  return readdirSync(path, options);
}

export async function rmdir(path: string): Promise<void> {
  rmdirSync(path);
}

export async function rm(path: string, options?: RmOptions): Promise<void> {
  rmSync(path, options);
}

export async function unlink(path: string): Promise<void> {
  unlinkSync(path);
}

export async function rename(oldPath: string, newPath: string): Promise<void> {
  renameSync(oldPath, newPath);
}

export async function symlink(target: string, path: string, type?: string | null): Promise<void> {
  symlinkSync(target, path, type);
}

/** The canonical path. This one asks the system instead of walking the path, as Node's does, so a
 * failure names the call and the path as given. */
export async function realpath(path: string): Promise<string> {
  try {
    return canonical(path);
  } catch (error) {
    throw new SystemError(stdCode(error), 'realpath', path);
  }
}

export async function chmod(path: string, mode: number | string): Promise<void> {
  chmodSync(path, mode);
}

export async function utimes(
  path: string,
  atime: number | Date,
  mtime: number | Date,
): Promise<void> {
  utimesSync(path, atime, mtime);
}
