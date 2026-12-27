// `node:url` — `pathToFileURL` and `fileURLToPath` (plan.md §11c T11.6). The conversions live in
// `internal/url.ts`; this module is the public surface Claude Code and `createRequire` need first.

import { platform } from 'std/os';
import { fileHrefToPath, pathToFileHref } from './internal/url.ts';
import { resolve } from './path.ts';

/** A `file:` URL string in object form; only `href` is needed for the landed subset. */
export class URL {
  readonly href: string;

  constructor(href: string) {
    this.href = href;
  }

  toString(): string {
    return this.href;
  }
}

/** A path as a `file:` URL, as Node's `pathToFileURL` answers it: resolved against the working
 * directory first (`a/b` is not a host `a`), with a trailing slash kept. Windows paths are not in
 * the landed subset and pass through unchanged. */
export function pathToFileURL(path: string): URL {
  if (platform() === 'win32') return new URL(pathToFileHref(path));
  const resolved = resolve(path);
  const slash = path.endsWith('/') && !resolved.endsWith('/') ? '/' : '';
  return new URL(pathToFileHref(resolved + slash));
}

/** A `file:` URL or its `href` as a host path, as Node's `fileURLToPath` answers it. */
export function fileURLToPath(url: string | URL): string {
  const href = typeof url === 'string' ? url : url.href;
  return fileHrefToPath(href);
}
