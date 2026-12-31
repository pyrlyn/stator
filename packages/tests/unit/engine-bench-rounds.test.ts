import { describe, expect, it } from 'vitest';
import { compare, jitProof, rotated, sharedGeomean, spread } from '../engine/rounds-protocol.ts';

describe('engine:bench rounds', () => {
  it('lets each engine go first equally often', () => {
    const first = Array.from({ length: 6 }, (_, round) => rotated(['v8', 'jit'], round)[0]);
    expect(first).toEqual(['v8', 'jit', 'v8', 'jit', 'v8', 'jit']);
    expect(rotated(['a', 'b', 'c'], 4)).toEqual(['b', 'c', 'a']);
  });

  it('reports the median and the quartiles, and rejects samples that are no times', () => {
    expect(spread([5, 1, 4, 2, 3])).toEqual({ min: 1, p25: 2, median: 3, p75: 4, max: 5 });
    for (const bad of [[], [1, 0], [1, Number.NaN], [-1]]) expect(() => spread(bad)).toThrow();
  });

  it('pairs the engines by round', () => {
    // Every round the engine takes twice as long, whatever the host does between rounds.
    const { ratio, ratios } = compare([20, 40, 60, 80, 100], [10, 20, 30, 40, 50]);
    expect(ratios).toEqual([2, 2, 2, 2, 2]);
    expect(ratio.p75 - ratio.p25).toBe(0);
    expect(() => compare([1, 2], [1])).toThrow(/unpaired/);
  });

  it('names a faster engine only when the ranges do not overlap', () => {
    expect(compare([1, 1, 1, 1, 1], [2, 2, 2, 2, 2]).faster).toBe('jit');
    expect(compare([3, 3, 3, 3, 3], [2, 2, 2, 2, 2]).faster).toBe('v8');
    // The best run alone would call the engine faster here.
    expect(compare([1, 5, 5, 5, 5], [2, 4, 5, 6, 6]).faster).toBe('unclear');
    expect(compare([1, 1], [2, 2]).faster).toBe('unclear');
  });

  it('means both engines over the same programs and names the others', () => {
    const shared = sharedGeomean([
      { program: 'a', output: '1', v8Ms: [10], jitMs: [20] },
      { program: 'b', output: '1', v8Ms: [40], jitMs: [20] },
      { program: 'missing', output: '1' },
      { program: 'v8 only', output: '1', v8Ms: [1000] },
    ]);
    expect(shared.programs).toEqual(['a', 'b']);
    expect(shared.excluded).toEqual(['missing', 'v8 only']);
    expect(shared.v8Ms).toBeCloseTo(20);
    expect(shared.jitMs).toBeCloseTo(20);
    expect(sharedGeomean([{ program: 'a', output: '' }]).jitMs).toBeNull();
  });

  it('separates native code from functions left to the interpreter', () => {
    const proof = jitProof(
      [
        'jit: main: compiled: 12 instructions, 340 bytes',
        'the program wrote this',
        'jit-time: main compiled 1 2 3 4',
        'jit: gen: rejected: generator',
      ].join('\n'),
    );
    expect(proof.compiled).toEqual(['main: compiled: 12 instructions, 340 bytes']);
    expect(proof.rejected).toEqual(['gen: rejected: generator']);
    expect(() => jitProof('jit: main: inlined')).toThrow(/unknown/);
  });
});
