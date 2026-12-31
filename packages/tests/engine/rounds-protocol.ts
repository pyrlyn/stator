/* What bench.ts concludes from its rounds (docs/ENGINE.md §4), kept apart from the timing so it can
 * be tested without running anything. */
import { pairedRuntime } from '../bench/gate.ts';
import { percentile } from './steady-protocol.ts';

/** `tools` in the order round `round` runs them: each goes first equally often, so a host that
 * slows down or speeds up during the recording does not favor one of them. */
export function rotated<T>(tools: readonly T[], round: number): readonly T[] {
  const offset = tools.length === 0 ? 0 : round % tools.length;
  return [...tools.slice(offset), ...tools.slice(0, offset)];
}

export interface Spread {
  readonly min: number;
  readonly p25: number;
  readonly median: number;
  readonly p75: number;
  readonly max: number;
}

export function spread(values: readonly number[]): Spread {
  if (values.length === 0 || values.some((v) => !Number.isFinite(v) || v <= 0))
    throw new Error(`invalid samples: ${JSON.stringify(values)}`);
  return {
    min: percentile(values, 0),
    p25: percentile(values, 0.25),
    median: percentile(values, 0.5),
    p75: percentile(values, 0.75),
    max: percentile(values, 1),
  };
}

/** Quartiles of fewer rounds than this are single samples, and decide nothing. */
export const MIN_ROUNDS = 5;

export interface Comparison {
  /** JIT time over V8 time, round by round: the two runs of a round are neighbors in time. */
  readonly ratios: readonly number[];
  readonly ratio: Spread;
  /** The faster engine, when even its slower quartile beats the other's faster one. */
  readonly faster: 'jit' | 'v8' | 'unclear';
}

export function compare(jitMs: readonly number[], v8Ms: readonly number[]): Comparison {
  if (jitMs.length !== v8Ms.length)
    throw new Error(`unpaired rounds: ${String(jitMs.length)} and ${String(v8Ms.length)}`);
  const jit = spread(jitMs);
  const v8 = spread(v8Ms);
  const ratios = jitMs.map((ms, round) => ms / (v8Ms[round] ?? Number.NaN));
  const decided = jitMs.length >= MIN_ROUNDS;
  return {
    ratios,
    ratio: spread(ratios),
    faster: decided && jit.p75 < v8.p25 ? 'jit' : decided && v8.p75 < jit.p25 ? 'v8' : 'unclear',
  };
}

export interface JitProof {
  /** Templates that ran as native code. */
  readonly compiled: readonly string[];
  /** Templates the JIT left to the interpreter, with its reason. */
  readonly rejected: readonly string[];
}

/** Reads a `STATOR_JIT_TRACE=1` run: a time in `jit` mode is a time of native code only when
 * something was compiled. */
export function jitProof(stderr: string): JitProof {
  const compiled: string[] = [];
  const rejected: string[] = [];
  for (const line of stderr.split('\n')) {
    if (!line.startsWith('jit: ')) continue;
    const entry = line.slice('jit: '.length);
    if (entry.includes(': compiled: ')) compiled.push(entry);
    else if (entry.includes(': rejected: ')) rejected.push(entry);
    else throw new Error(`unknown JIT trace record: ${line}`);
  }
  return { compiled, rejected };
}

export interface EngineTimes {
  readonly program: string;
  readonly output: string;
  /** One time per round; absent when the engine has no verified answer for the program. */
  readonly v8Ms?: readonly number[];
  readonly jitMs?: readonly number[];
}

/** Both engines' geomean of medians, over the programs both ran and no others. `pairedRuntime`
 * calls the time it takes a best; here it is the median. */
export function sharedGeomean(rows: readonly EngineTimes[]) {
  const timed = (pick: (row: EngineTimes) => readonly number[] | undefined) =>
    rows.flatMap((row) => {
      const samples = pick(row);
      return samples === undefined
        ? []
        : [
            {
              program: row.program,
              output: row.output,
              runtimeMsBest: spread(samples).median,
            },
          ];
    });
  const shared = pairedRuntime(
    rows.map((row) => row.program),
    timed((row) => row.jitMs),
    timed((row) => row.v8Ms),
  );
  return {
    programs: shared.programs,
    excluded: shared.excluded,
    jitMs: shared.statorMs,
    v8Ms: shared.referenceMs,
  };
}
