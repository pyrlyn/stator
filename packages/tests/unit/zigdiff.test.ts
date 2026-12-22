import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { FOLD_PROBE, runStage } from '../zigdiff/run.ts';

test('hand-built HIR has no source to lower', async () => {
  const oracle = mkdtempSync(join(tmpdir(), 'stator-fold-probe-'));
  try {
    const dir = join(oracle, 'synthetic_folds');
    mkdirSync(dir);
    writeFileSync(join(dir, 'lowered.json'), '{}');
    const result = await runStage('lower', [FOLD_PROBE], oracle, true);
    assert.equal(result.counts.cases, 0);
    assert.deepEqual(result.differences, []);
  } finally {
    rmSync(oracle, { recursive: true, force: true });
  }
});
