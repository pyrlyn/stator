/* Weekly benchmark recorder (plan.md §9 Task 6.3). Extends the Phase 2 baseline shape. */
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempDisposableSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { arch, cpus, hostname, platform, release, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  benchKey,
  benchPrograms,
  engineAgnostic,
  type BenchProgram,
} from '../support/bench-programs.ts';
import { nodePath } from '../support/node-path.ts';
import { onPath } from '../support/on-path.ts';
import { type TimedRun, timedRun } from '../support/timed-run.ts';
import { geomean, pairedRuntime, REGRESSION_POLICY, regressionGate } from './gate.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const CLI = join(REPO, 'compiler', 'src', 'cli', 'main.ts');
const RESULTS = join(HERE, 'results');
const RUNS = 5;

interface ProgramMeasurement {
  readonly program: string;
  readonly startupMsBest: number;
  readonly runtimeMsBest: number;
  readonly peakRssBytes: number;
  readonly peakRssRaw: number;
  readonly binaryBytes: number;
  readonly output: string;
}

interface EngineResult {
  readonly engine: string;
  readonly version: string;
  readonly measurements: readonly ProgramMeasurement[];
  /** Programs a reference engine could not run, with the first line of why. Never Stator's: a
   * Stator failure aborts the recording. */
  readonly failures?: readonly { readonly program: string; readonly reason: string }[];
}

function hostId(): string {
  return `${platform()}-${arch()}-${hostname()}`.replace(/[^A-Za-z0-9_.-]/g, '_');
}

function run(command: string, args: readonly string[], timeout = 120_000): TimedRun {
  return timedRun(command, args, { timeout });
}

function clangVersion(): string {
  const cc = process.env['CC'] ?? 'clang';
  return execFileSync(cc, ['--version'], { encoding: 'utf8' }).split('\n')[0] ?? 'unknown';
}

function measureStator(bench: BenchProgram, expected: string): ProgramMeasurement {
  const program = benchKey(bench);
  const source = bench.path;
  using work = mkdtempDisposableSync(join(tmpdir(), `stator-bench-${process.pid}-`));
  const output = join(work.path, 'app');
  let compileBest = Number.POSITIVE_INFINITY;
  for (let i = 0; i < RUNS; i += 1) {
    const started = process.hrtime.bigint();
    const result = run(process.execPath, [
      CLI,
      'build',
      source,
      '-o',
      output,
      `--mode=${bench.mode}`,
    ]);
    compileBest = Math.min(compileBest, Number(process.hrtime.bigint() - started) / 1e6);
    if (result.status !== 0)
      throw new Error(`stator build failed for ${program}: ${result.stderr.trim()}`);
  }
  let runtimeBest = Number.POSITIVE_INFINITY;
  let peak = 0;
  let raw = 0;
  for (let i = 0; i < RUNS; i += 1) {
    const started = process.hrtime.bigint();
    const result = run(output, []);
    runtimeBest = Math.min(runtimeBest, Number(process.hrtime.bigint() - started) / 1e6);
    peak = Math.max(peak, result.maxRssBytes);
    raw = Math.max(raw, result.maxRssRaw);
    if (result.status !== 0 || result.stdout !== expected)
      throw new Error(`stator result mismatch for ${program}`);
  }
  return {
    program,
    startupMsBest: compileBest,
    runtimeMsBest: runtimeBest,
    peakRssBytes: peak,
    peakRssRaw: raw,
    binaryBytes: statSync(output).size,
    output: expected,
  };
}

function probe(name: string): { readonly path: string; readonly version: string } | undefined {
  try {
    const path = name === 'node' ? nodePath() : onPath(name);
    if (path === undefined) return undefined;
    const version = run(path, ['--version'], 10_000).stdout.split('\n')[0] ?? 'unknown';
    return { path, version };
  } catch {
    return undefined;
  }
}

function measureEngine(
  name: string,
  path: string,
  version: string,
  programs: readonly BenchProgram[],
  expected: ReadonlyMap<string, string>,
  stripped: ReadonlyMap<string, string>,
): EngineResult {
  const measurements: ProgramMeasurement[] = [];
  const failures: { program: string; reason: string }[] = [];
  for (const bench of programs) {
    const program = benchKey(bench);
    const source = stripped.get(program) ?? bench.path;
    const want = expected.get(program) ?? '';
    let best = Number.POSITIVE_INFINITY;
    let peak = 0;
    let raw = 0;
    let failed = false;
    for (let i = 0; i < RUNS && !failed; i += 1) {
      const started = process.hrtime.bigint();
      const result = run(path, [source]);
      best = Math.min(best, Number(process.hrtime.bigint() - started) / 1e6);
      peak = Math.max(peak, result.maxRssBytes);
      raw = Math.max(raw, result.maxRssRaw);
      if (result.status !== 0 || result.stdout !== want) {
        // A reference engine's gap is its own, not a reason to lose the whole recording; it
        // gets no time, so no number in the file is a wrong answer computed quickly.
        failures.push({
          program,
          reason:
            result.stderr.trim().split('\n')[0] ||
            `exit ${String(result.status)}, stdout differs from Node`,
        });
        failed = true;
      }
    }
    if (failed) continue;
    measurements.push({
      program,
      startupMsBest: best,
      runtimeMsBest: best,
      peakRssBytes: peak,
      peakRssRaw: raw,
      binaryBytes: 0,
      output: want,
    });
  }
  return { engine: name, version, measurements, failures };
}

/** Each `ts`-mode program with its types erased, as a `.js` file in `dir`: the reference engines
 * are JavaScript engines, and only some of them strip TypeScript themselves. Erasure is all
 * these programs need (`erasableSyntaxOnly`), so the stripped file is the same program. */
function strippedCopies(benches: readonly BenchProgram[], dir: string): Map<string, string> {
  const copies = new Map<string, string>();
  for (const bench of benches) {
    if (bench.mode !== 'ts') continue;
    const js = join(dir, `${bench.name.replace(/\.ts$/, '')}.js`);
    writeFileSync(js, stripTypeScriptTypes(readFileSync(bench.path, 'utf8')));
    copies.set(benchKey(bench), js);
  }
  return copies;
}

function sameHostPrevious(): { readonly path: string; readonly stator: EngineResult } | undefined {
  if (!existsSync(RESULTS)) return undefined;
  const files = readdirSync(RESULTS)
    .filter((file) => file.endsWith(`-${hostId()}.json`))
    .sort();
  const file = files.at(-1);
  if (file === undefined) return undefined;
  const parsed: unknown = JSON.parse(readFileSync(join(RESULTS, file), 'utf8'));
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('engines' in parsed) ||
    !Array.isArray(parsed.engines)
  )
    return undefined;
  const stator = parsed.engines.find(
    (engine): engine is EngineResult =>
      typeof engine === 'object' &&
      engine !== null &&
      'engine' in engine &&
      engine.engine === 'stator',
  );
  return stator === undefined ? undefined : { path: join(RESULTS, file), stator };
}

interface Test262Rate {
  readonly passed: number;
  readonly total: number;
}

/** Test262 `language/` through the interpreter (plan T14.2), summed from the ratchet that
 * `zig build test262-exec -- --update` records: that driver measures it, this page only shows it. */
export function interpreterTest262(
  file = join(REPO, 'engine', 'test262-exec.json'),
): Test262Rate | undefined {
  if (!existsSync(file)) return undefined;
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null || !('dirs' in parsed)) return undefined;
  const dirs: unknown = parsed.dirs;
  if (typeof dirs !== 'object' || dirs === null) return undefined;
  let passed = 0;
  let total = 0;
  for (const counts of Object.values(dirs)) {
    if (typeof counts !== 'object' || counts === null) continue;
    if (!('passed' in counts) || !('total' in counts)) continue;
    if (typeof counts.passed !== 'number' || typeof counts.total !== 'number') continue;
    passed += counts.passed;
    total += counts.total;
  }
  return total === 0 ? undefined : { passed, total };
}

export function test262Cell(rate: Test262Rate | undefined): string {
  return rate === undefined
    ? '—'
    : `${((rate.passed * 100) / rate.total).toFixed(2)}% (${String(rate.passed)} / ${String(rate.total)})`;
}

function main(): void {
  const benches = benchPrograms();
  const programs = benches.map(benchKey);
  const comparable = benches.filter(engineAgnostic);
  const eligible = comparable.map(benchKey);
  const statorOnly = programs.filter((key) => !eligible.includes(key));
  const expected = new Map<string, string>();
  for (const bench of benches) {
    // The benchmark oracle: ground truth output comes from `nodePath()`, while the stator
    // build in `measureStator` stays on the compiler host (`process.execPath`).
    const result = run(nodePath(), [bench.path]);
    if (result.status !== 0)
      throw new Error(`Node benchmark oracle failed for ${bench.name}: ${result.stderr.trim()}`);
    expected.set(benchKey(bench), result.stdout);
  }
  const stator: EngineResult = {
    engine: 'stator',
    version: 'working tree',
    measurements: benches.map((bench) => measureStator(bench, expected.get(benchKey(bench)) ?? '')),
  };
  const engines: EngineResult[] = [stator];
  const strippedDir = mkdtempSync(join(tmpdir(), `stator-bench-js-${process.pid}-`));
  try {
    const stripped = strippedCopies(comparable, strippedDir);
    for (const name of ['node', 'bun', 'qjs', 'perry', 'scriptc', 'hermes']) {
      const found = probe(name);
      engines.push(
        found === undefined
          ? { engine: name, version: 'absent', measurements: [] }
          : measureEngine(name, found.path, found.version, comparable, expected, stripped),
      );
    }
  } finally {
    rmSync(strippedDir, { recursive: true, force: true });
  }
  const comparisons = engines.slice(1).map(({ engine, version, measurements }) => ({
    engine,
    version,
    ...pairedRuntime(eligible, stator.measurements, measurements),
  }));
  const stamp = new Date().toISOString();
  const test262 = interpreterTest262();
  const result = {
    recordedAt: stamp,
    host: {
      id: hostId(),
      platform: platform(),
      release: release(),
      arch: arch(),
      cpu: cpus()[0]?.model ?? 'unknown',
    },
    toolchain: { node: process.version, clang: clangVersion(), generatedCFlags: '-std=c11 -O2' },
    runsPerProgram: RUNS,
    programs,
    engines,
    comparisons,
    statorOnly,
    interpreterTest262: test262 ?? null,
    regression: {
      thresholdPercent: REGRESSION_POLICY.geomeanPercent,
      programThresholdPercent: REGRESSION_POLICY.programPercent,
      programFloorMs: REGRESSION_POLICY.programFloorMs,
      statorGeomeanMs: geomean(stator.measurements),
    },
  };
  const previous = sameHostPrevious();
  if (previous !== undefined) {
    const gate = regressionGate(previous.stator.measurements, stator.measurements);
    for (const program of gate.added)
      process.stdout.write(`bench: ${program} is new (no previous result on this host)\n`);
    if (gate.failures.length > 0)
      throw new Error(`against ${previous.path}:\n  ${gate.failures.join('\n  ')}`);
  }
  mkdirSync(RESULTS, { recursive: true });
  // Full timestamp, not `stamp.slice(0, 10)`: two recordings on the same day wrote the same file,
  // so the second SILENTLY REPLACED the first and the regression gate lost the run it should have
  // compared against. Step 5's clause is "appended, never overwritten"; the date alone cannot be.
  const path = join(RESULTS, `${stamp.replace(/[:.]/g, '-')}-${hostId()}.json`);
  writeFileSync(path, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  const oldBaseline: unknown = JSON.parse(readFileSync(join(HERE, 'baseline.json'), 'utf8'));
  writeFileSync(
    join(HERE, 'baseline.json'),
    `${JSON.stringify({ ...(typeof oldBaseline === 'object' && oldBaseline !== null ? oldBaseline : {}), recordedAt: stamp, programs, engines, comparisons, statorOnly, regression: result.regression }, null, 2)}\n`,
    'utf8',
  );
  const lines = [
    '# Stator benchmark page',
    '',
    `Generated: ${stamp}`,
    '',
    `Test262 language/ (Stator interpreter): ${test262Cell(test262)}`,
    '',
    `Process wall time including startup, best of ${String(RUNS)}. Each row uses its own shared programs.`,
    `Stator-only regression programs: ${statorOnly.join(', ')}.`,
    '',
    '| Reference | Version | Shared | Stator geomean (ms) | Reference geomean (ms) |',
    '|---|---|---:|---:|---:|',
  ];
  for (const pair of comparisons) {
    lines.push(
      `| ${pair.engine} | ${pair.version} | ${String(pair.programs.length)}/${String(eligible.length)} | ${pair.statorMs?.toFixed(2) ?? '—'} | ${pair.referenceMs?.toFixed(2) ?? '—'} |`,
    );
  }
  for (const pair of comparisons) {
    if (pair.excluded.length > 0 && pair.version !== 'absent')
      lines.push('', `Excluded for ${pair.engine}: ${pair.excluded.join(', ')}.`);
  }
  const gaps = engines.flatMap((engine) =>
    (engine.failures ?? []).map((f) => `- ${engine.engine} on ${f.program}: ${f.reason}`),
  );
  if (gaps.length > 0) lines.push('', 'Not run by a reference engine:', '', ...gaps);
  writeFileSync(join(HERE, 'README.md'), `${lines.join('\n')}\n`, 'utf8');
  process.stdout.write(`bench: recorded ${String(programs.length)} programs to ${path}\n`);
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href)
  main();
