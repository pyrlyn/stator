/* V8 against the stator engine's JIT (plan/T67, plan/T67.1): the TypeScript bench programs and
 * the JavaScript ones in engine/bench/ under the pinned Node and under `stator-engine run
 * --mode=jit`, built ReleaseFast. V8 is the only reference: the goal is to beat it.
 *
 *   node packages/tests/engine/bench.ts [--runs=N]
 *
 * Every run is a fresh process, timed by wall clock from spawn to exit, so start-up is included;
 * steady.ts measures warmed code and startup.ts compilation. A round runs every program once
 * under each engine, and the engine that goes first alternates. One round before the first is
 * not timed.
 *
 * Every run's stdout must equal Node's. A wrong answer never gets a time: V8 failing aborts the
 * run, and a program the engine cannot run yet is a ✗ in its cell with the reason under the
 * table, so one missing builtin does not hide the rest of the measurement. A separate run with
 * the JIT's trace, never timed, shows whether the program ran native code at all; one that did
 * not measured the interpreter, and is in no mean. Results go to
 * engine/results/ (ignored) with every sample, and the table to stdout. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { hostname, loadavg } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { benchPrograms, engineAgnostic } from '../support/bench-programs.ts';
import { nodePath } from '../support/node-path.ts';
import { timedRun } from '../support/timed-run.ts';
import { engineBinary } from './binary.ts';
import {
  compare,
  jitProof,
  MIN_ROUNDS,
  rotated,
  sharedGeomean,
  spread,
  type JitProof,
} from './rounds-protocol.ts';
import { benchEnv, runInfo, sha256 } from './run-info.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const BENCH = join(HERE, '..', 'bench');
const PROGRAMS = [
  ...benchPrograms()
    .filter((p) => p.mode === 'ts' && engineAgnostic(p))
    .map((p) => p.path),
  join(BENCH, 'memory', 'programs', 'hello.ts'),
  join(BENCH, 'memory', 'programs', 'objects-churn.ts'),
  join(BENCH, 'memory', 'programs', 'objects-retained.ts'),
  ...benchPrograms()
    .filter((p) => p.mode === 'js')
    .map((p) => p.path),
];

let runs = 10;
for (const arg of process.argv.slice(2)) {
  if (!/^--runs=[1-9][0-9]*$/.test(arg)) throw new Error(`unknown option: ${arg}`);
  runs = Number(arg.slice('--runs='.length));
  if (!Number.isSafeInteger(runs) || runs > 1000) throw new Error('runs must be 1..1000');
}

const engine = engineBinary('ReleaseFast');
const node = nodePath();
const v8 = { name: 'node (V8)', command: node, args: [] as readonly string[] };
const jit = { name: 'engine jit', command: engine, args: ['run', '--mode=jit'] };
const tools = [v8, jit];
type Tool = (typeof tools)[number];

interface Sample {
  readonly round: number;
  readonly ms: number;
  /** 0 when the host has no /usr/bin/time to ask. */
  readonly peakRssBytes: number;
}

interface Program {
  readonly path: string;
  readonly expected: string;
  readonly samples: Map<Tool, Sample[]>;
  failed?: string;
}

function measure(program: Program, tool: Tool, round: number): void {
  const r = timedRun(tool.command, [...tool.args, program.path], {
    env: benchEnv,
    timeout: 600_000,
  });
  if (r.status !== 0 || r.stdout !== program.expected) {
    if (tool === v8)
      throw new Error(
        `${tool.name} on ${basename(program.path)}: exit ${String(r.status)}, stdout ${JSON.stringify(r.stdout.slice(0, 200))}, want ${JSON.stringify(program.expected.slice(0, 200))}\n${r.stderr}`,
      );
    program.failed =
      r.stderr.trim().split('\n')[0] || `exit ${String(r.status)}, stdout differs from Node`;
    return;
  }
  if (round < 0) return;
  program.samples.get(tool)?.push({ round, ms: r.ms, peakRssBytes: r.maxRssBytes });
}

/** Trace output costs time and mixes with the program's stderr, so this run is never timed. */
function traced(program: Program): JitProof {
  const r = timedRun(jit.command, [...jit.args, program.path], {
    env: { ...benchEnv, STATOR_JIT_TRACE: '1' },
    timeout: 600_000,
  });
  if (r.status !== 0 || r.stdout !== program.expected)
    throw new Error(`${basename(program.path)} answers differently under STATOR_JIT_TRACE=1`);
  return jitProof(r.stderr);
}

const info = runInfo();
const engineSha256 = sha256(engine);
const programs = PROGRAMS.map((path): Program => {
  const oracle = timedRun(node, [path], { env: benchEnv, timeout: 600_000 });
  if (oracle.status !== 0) throw new Error(`Node failed on ${basename(path)}: ${oracle.stderr}`);
  return { path, expected: oracle.stdout, samples: new Map(tools.map((tool) => [tool, []])) };
});
for (let round = -1; round < runs; round += 1)
  for (const program of programs)
    for (const tool of rotated(tools, round + 1))
      if (program.failed === undefined) measure(program, tool, round);

const rows = programs.map((program) => {
  const samples = tools.map((tool) => ({
    tool: tool.name,
    samples: program.samples.get(tool) ?? [],
  }));
  const base = {
    program: basename(program.path),
    sha256: sha256(program.path),
    output: program.expected,
  };
  // An engine that failed in a later round keeps its samples in the file and gets no time.
  if (program.failed !== undefined) return { ...base, failed: program.failed, raw: samples };
  const ms = (tool: Tool): number[] => (program.samples.get(tool) ?? []).map((s) => s.ms);
  const rss = (tool: Tool): number =>
    Math.max(...(program.samples.get(tool) ?? []).map((s) => s.peakRssBytes));
  const v8Ms = ms(v8);
  const jitMs = ms(jit);
  return {
    ...base,
    v8Ms,
    jitMs,
    v8Spread: spread(v8Ms),
    jitSpread: spread(jitMs),
    peakRssBytes: { v8: rss(v8), jit: rss(jit) },
    comparison: compare(jitMs, v8Ms),
    jitProof: traced(program),
    raw: samples,
  };
});
if (sha256(engine) !== engineSha256) throw new Error(`${engine} was rebuilt during the recording`);
// A program with no native code in it measured the interpreter: its time stays in the table, out of
// the mean of the JIT.
const shared = sharedGeomean(
  rows.map((r) =>
    'failed' in r || r.jitProof.compiled.length === 0
      ? { program: r.program, output: r.output }
      : r,
  ),
);

const fmt = (n: number): string => (n >= 100 ? n.toFixed(0) : n.toFixed(1));
const range = (s: { readonly median: number; readonly p25: number; readonly p75: number }) =>
  `${fmt(s.median)} (${fmt(s.p25)}–${fmt(s.p75)})`;
const mb = (bytes: number): string => (bytes === 0 ? '—' : fmt(bytes / (1 << 20)));
const times = (n: number): string => `${n.toFixed(2)}x`;
const failures = rows.flatMap((r) => ('failed' in r ? [`- ${r.program}: ${r.failed}`] : []));
const interpreted = rows.flatMap((r) =>
  'failed' in r || r.jitProof.compiled.length > 0 ? [] : [r.program],
);
const lines = [
  `Recorded ${new Date().toISOString()} on ${info.cpu} (${info.platform} ${info.os}, ${info.arch}); Node ${info.node}, V8 ${info.v8}, Zig ${info.zig}, engine ReleaseFast.`,
  `Wall ms of a fresh process, start-up included: median (p25–p75) of ${String(runs)} alternating rounds. The ratio is jit time over V8 time, paired by round: above 1 the engine is slower.`,
  '',
  '| program | V8 ms | jit ms | jit / V8 | faster | functions native / interpreted | V8 MB | jit MB |',
  '|---|---:|---:|---:|---|---:|---:|---:|',
  ...rows.map((r) =>
    'failed' in r
      ? `| ${r.program} | ✗ | ✗ | — | — | — | — | — |`
      : `| ${r.program} | ${range(r.v8Spread)} | ${range(r.jitSpread)} | ${times(r.comparison.ratio.median)} (${times(r.comparison.ratio.p25)}–${times(r.comparison.ratio.p75)}) | ${r.comparison.faster} | ${String(r.jitProof.compiled.length)} / ${String(r.jitProof.rejected.length)} | ${mb(r.peakRssBytes.v8)} | ${mb(r.peakRssBytes.jit)} |`,
  ),
  '',
  shared.v8Ms === null || shared.jitMs === null
    ? 'No program ran native code with a verified answer.'
    : `Geomean of medians over the ${String(shared.programs.length)} of ${String(rows.length)} programs that both engines ran and the JIT compiled some of: V8 ${fmt(shared.v8Ms)} ms, jit ${fmt(shared.jitMs)} ms, ${times(shared.jitMs / shared.v8Ms)}.`,
  `"faster" names an engine only when the interquartile ranges do not overlap${runs < MIN_ROUNDS ? `, which needs --runs=${String(MIN_ROUNDS)} or more` : ''}.`,
  ...(interpreted.length === 0
    ? []
    : ['', `Interpreted only, so not in the mean: ${interpreted.join(', ')}.`]),
  ...(failures.length === 0
    ? []
    : ['', `Not run by the engine yet, and in no mean (${String(failures.length)}):`, ...failures]),
];
process.stdout.write(`${lines.join('\n')}\n`);

const out = join(HERE, 'results');
mkdirSync(out, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const file = join(
  out,
  `${stamp}-${info.platform}-${info.arch}-${hostname()}.json`.replace(/[^A-Za-z0-9_./-]/g, '_'),
);
const metadata = {
  ...info,
  loadAfter: loadavg(),
  runs,
  build: process.env['STATOR_ENGINE'] ? 'external (unverified)' : 'ReleaseFast',
  engineSha256,
  nodeSha256: sha256(node),
  tools,
};
writeFileSync(file, `${JSON.stringify({ metadata, shared, rows }, null, 2)}\n`);
process.stdout.write(`wrote ${file}\n`);
