// `packages/node`'s file URL conversions against Node's `fileURLToPath` and `pathToFileURL`
// (pyrlyn/stator#334, #335, #539), under the POSIX and the Windows rules on every host. The
// comparison runs in a child so the `std/encoding` shim hook does not leak into other unit tests.

import { strict as assert } from 'node:assert';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execa } from 'execa';
import { test } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const TO_PATH_PROBE = join(HERE, 'file-href-to-path-probe.ts');
const TO_HREF_PROBE = join(HERE, 'path-to-file-href-probe.ts');

test('pathToFileHref matches Node pathToFileURL, Windows paths included (#334, #539)', async () => {
  const result = await execa(process.execPath, [TO_HREF_PROBE], {
    reject: false,
    stripFinalNewline: false,
  });
  assert.equal(result.exitCode, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /pathToFileHref matches pathToFileURL for \d+ paths/);
});

test('fileHrefToPath matches Node fileURLToPath, including the #335 and #539 cases', async () => {
  const result = await execa(process.execPath, [TO_PATH_PROBE], {
    reject: false,
    stripFinalNewline: false,
  });
  assert.equal(result.exitCode, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /fileHrefToPath matches fileURLToPath for \d+ cases/);
});
