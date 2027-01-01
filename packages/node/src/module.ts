// `node:module` — `createRequire`, `isBuiltin` and `builtinModules` (plan.md §11c T11.5), after
// Node v26.7.0 lib/internal/modules. The `require` it makes resolves BUILT-INS only: a project's
// own CommonJS files and its packages go through the bundler at build time (docs/BUNDLER.md §4),
// so at run time there is nothing else to load, and any other id throws Node's
// `MODULE_NOT_FOUND`. A built-in Stator has not landed yet throws `ERR_UNKNOWN_BUILTIN_MODULE`
// with a message naming T11.6. Two subset gaps: `require` is a plain function, so
// `require.resolve`, `require.cache` and `require.main` are absent (a function with properties
// is not-yet), and the errors do not extend `Error` (internal/errors.ts).

import assert from './assert.ts';
import crypto from './crypto.ts';
import { existsSync, realpathSync } from './internal/fs.ts';
import { NodeError } from './internal/errors.ts';
import fs from './fs.ts';
import fsPromises from './fs/promises.ts';
import { fileHrefToPath } from './internal/url.ts';
import os from './os.ts';
import path from './path.ts';
import { dirname, join, resolve } from './path.ts';
import perfHooks from './perf_hooks.ts';
import process, { platform } from './process.ts';
import timers from './timers.ts';
import * as url from './url.ts';

/** The pinned Node's `require('node:module').builtinModules` (v26.7.0, checked 2026-10-02):
 * every bare id, then the four that exist only with the `node:` prefix. */
export const builtinModules: readonly string[] = [
  '_http_agent',
  '_http_client',
  '_http_common',
  '_http_incoming',
  '_http_outgoing',
  '_http_server',
  '_tls_common',
  '_tls_wrap',
  'assert',
  'assert/strict',
  'async_hooks',
  'buffer',
  'child_process',
  'cluster',
  'console',
  'constants',
  'crypto',
  'dgram',
  'diagnostics_channel',
  'dns',
  'dns/promises',
  'domain',
  'events',
  'fs',
  'fs/promises',
  'http',
  'http2',
  'https',
  'inspector',
  'inspector/promises',
  'module',
  'net',
  'os',
  'path',
  'path/posix',
  'path/win32',
  'perf_hooks',
  'process',
  'punycode',
  'querystring',
  'readline',
  'readline/promises',
  'repl',
  'stream',
  'stream/consumers',
  'stream/promises',
  'stream/web',
  'string_decoder',
  'sys',
  'timers',
  'timers/promises',
  'tls',
  'trace_events',
  'tty',
  'url',
  'util',
  'util/types',
  'v8',
  'vm',
  'wasi',
  'worker_threads',
  'zlib',
  'node:sea',
  'node:sqlite',
  'node:test',
  'node:test/reporters',
];

/** Whether `id` names a built-in, with or without the `node:` prefix (`test` needs it). */
export function isBuiltin(id: string): boolean {
  if (builtinModules.includes(id)) return true;
  return id.startsWith('node:') && builtinModules.includes(id.slice('node:'.length));
}

/** The default export: Node's `Module` (minus the class itself, see the header). */
export class ModuleModule {
  readonly builtinModules = builtinModules;
  readonly createRequire = createRequire;
  readonly isBuiltin = isBuiltin;
}

const moduleObject = new ModuleModule();

/** The landed built-ins, by bare id. A module `packages/node` lands joins this table in the same
 * change (`unit/node-module.test.ts` checks that every one is here). */
function landed(id: string): unknown {
  switch (id) {
    case 'assert':
      return assert;
    case 'buffer':
      // A static called through a class object is not yet supported (plan-notes 399, 400), so the
      // named import and the global are `Buffer`'s spellings; `require` answers the not-yet error.
      return undefined;
    case 'crypto':
      return crypto;
    case 'fs':
      return fs;
    case 'fs/promises':
      return fsPromises;
    case 'module':
      return moduleObject;
    case 'os':
      return os;
    case 'path':
    case 'path/posix':
      return path;
    case 'perf_hooks':
      return perfHooks;
    case 'process':
      return process;
    case 'timers':
      return timers;
    case 'url':
      return url;
    default:
      return undefined;
  }
}

/** Match pinned Node's `ERR_DLOPEN_FAILED` message for a non-loadable `.node` file (issue #398). */
function nativeAddonLoadFailedMessage(resolved: string): string {
  if (platform === 'darwin') {
    let path = resolved;
    try {
      path = realpathSync(resolved);
    } catch {
      // Node still dlopens the resolved path when realpath fails; keep the candidate.
    }
    const cryptex = `/System/Volumes/Preboot/Cryptexes/OS${path}`;
    return `dlopen(${path}, 0x0001): tried: '${path}' (slice is not valid mach-o file), '${cryptex}' (no such file), '${path}' (slice is not valid mach-o file)`;
  }
  return `${resolved}: file too short`;
}

/** A non-built-in specifier relative to the requirer's path, when the file exists on disk. */
function resolveUserModulePath(filename: string, id: string): string | undefined {
  if (id.length === 0 || id.startsWith('node:')) {
    return undefined;
  }
  const base = dirname(filename);
  const candidate = id.startsWith('/') ? id : resolve(join(base, id));
  return existsSync(candidate) ? candidate : undefined;
}

function requireFrom(filename: string, id: string): unknown {
  const bare = id.startsWith('node:') ? id.slice('node:'.length) : id;
  if (!isBuiltin(id)) {
    if (id.startsWith('node:')) {
      throw new NodeError('Error', 'ERR_UNKNOWN_BUILTIN_MODULE', `No such built-in module: ${id}`);
    }
    const resolved = resolveUserModulePath(filename, id);
    if (resolved !== undefined && resolved.endsWith('.node')) {
      // The file is present; native loading is not N-API-complete yet, but Node answers
      // `ERR_DLOPEN_FAILED` here rather than `MODULE_NOT_FOUND` (issue #398).
      throw new NodeError('Error', 'ERR_DLOPEN_FAILED', nativeAddonLoadFailedMessage(resolved));
    }
    throw new NodeError(
      'Error',
      'MODULE_NOT_FOUND',
      `Cannot find module '${id}'\nRequire stack:\n- ${filename}`,
    );
  }
  const found = landed(bare);
  if (found === undefined) {
    throw new NodeError(
      'Error',
      'ERR_UNKNOWN_BUILTIN_MODULE',
      `No such built-in module: ${id} (not yet supported by Stator; planned for Phase 11, T11.6)`,
    );
  }
  return found;
}

/** A `require` for the module at `filename`: a `file:` URL (`import.meta.url`) or an absolute
 * path. The path only names the requirer in a `MODULE_NOT_FOUND` message. */
function invalidFilename(filename: string): NodeError {
  return new NodeError(
    'TypeError',
    'ERR_INVALID_ARG_VALUE',
    "The argument 'filename' must be a file URL object, file URL string, or absolute path " +
      `string. Received '${filename}'`,
  );
}

export function createRequire(filename: string): NodeRequire {
  let from = filename;
  if (filename.startsWith('file:')) {
    // Node's createRequire maps a fileURLToPath failure to ERR_INVALID_ARG_VALUE; do the same
    // so a --node golden that prints `e.code` matches Node byte-for-byte.
    try {
      from = fileHrefToPath(filename);
    } catch {
      throw invalidFilename(filename);
    }
  } else if (!filename.startsWith('/')) {
    throw invalidFilename(filename);
  }
  return (id: string): unknown => requireFrom(from, id);
}

export default moduleObject;
