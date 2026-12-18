// `node:url` — `pathToFileURL` and `fileURLToPath` (plan.md §11c T11.6). The conversions live in
// `internal/url.ts`; this module is the public surface Claude Code and `createRequire` need first.

import { fileHrefToPath, pathToFileHref } from './internal/url.ts';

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

/** An absolute path as a `file:` URL, as Node's `pathToFileURL` answers it. */
export function pathToFileURL(path: string): URL {
  return new URL(pathToFileHref(path));
}

/** A `file:` URL or its `href` as a host path, as Node's `fileURLToPath` answers it. */
export function fileURLToPath(url: string | URL): string {
  const href = typeof url === 'string' ? url : url.href;
  return fileHrefToPath(href);
}
