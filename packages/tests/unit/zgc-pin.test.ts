/* The collector pin is a commit in `packages/runtime/build.zig.zon`. `toolchain.md` names
 * that commit. The ZGC source migration left the doc on `ef3b440` after the zon moved to
 * `955f9f8`, so a reader of the pin list was looking at a collector the runtime no longer builds. */

import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'vitest';

test('toolchain.md names the zgc commit build.zig.zon pins', () => {
  const zon = readFileSync(
    new URL('../../../packages/runtime/build.zig.zon', import.meta.url),
    'utf8',
  );
  const pinned = /github\.com\/pyrlyn\/zgc#([0-9a-f]{40})/.exec(zon);
  assert.ok(pinned !== null, 'build.zig.zon has no pyrlyn/zgc commit pin');
  const sha = pinned[1];
  assert.ok(sha !== undefined);
  const short = sha.slice(0, 7);
  const toolchain = readFileSync(new URL('../../../toolchain.md', import.meta.url), 'utf8');
  const docs = readFileSync(new URL('../../../docs/TOOLCHAIN.md', import.meta.url), 'utf8');
  assert.match(toolchain, new RegExp(`zgc \\(pyrlyn/zgc\\) 0\\.1\\.0 at \`${short}\``));
  assert.match(docs, new RegExp(`pins \`${short}\``));
  assert.doesNotMatch(toolchain, /kxgc/);
  assert.doesNotMatch(docs, /kxgc/);
});
