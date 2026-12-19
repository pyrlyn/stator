import { strict as assert } from 'node:assert';
import { test } from 'vitest';
import { compileAndRunRaw, NATIVE_ONLY } from './helpers.ts';

test('Promise.all subscribes before resuming a generator that throws', NATIVE_ONLY, () => {
  const result = compileAndRunRaw(
    `function* values(): Generator<Promise<number>, void, undefined> {
       yield Promise.reject('element');
       throw new Error('iterator');
     }
     const p = Promise.all(values());
     console.log('returned');
     try { await p; } catch (e) { console.log((e as Error).message); }`,
    'promise-all-reject',
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.equal(result.stdout, 'returned\niterator\n');
});
