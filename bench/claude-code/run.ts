// Downloads @anthropic-ai/claude-code into a temp directory and tries two
// ahead-of-time builds: Stator (`--mode=js --node`) and `bun build --compile`.
// The package is proprietary. Nothing from it is written into this repository.
//
//   node bench/claude-code/run.ts
//   node bench/claude-code/run.ts --package-version 2.1.112
//
// The recorded measurements (hyperfine, /usr/bin/time -v) are
// bench/claude-code/results/2026-12-09.json. This script only downloads the
// package, runs `stator explain`, and runs `bun build --compile`. It writes
// bench/claude-code/results/local.json, which is gitignored. It is not part of
// `pnpm run ci`.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

interface CommandResult {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly error: string | null;
}

interface ExplainTally {
  readonly verdictLine: string;
  readonly counts: readonly (readonly [string, number])[];
}

const PACKAGE = '@anthropic-ai/claude-code';

function run(command: string, args: readonly string[], cwd: string): CommandResult {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    error: result.error === undefined ? null : result.error.message,
  };
}

function packageVersion(argv: readonly string[]): string {
  const flag = argv.indexOf('--package-version');
  const value = flag === -1 ? undefined : argv[flag + 1];
  if (value !== undefined && value !== '') return value;
  const viewed = run('npm', ['view', PACKAGE, 'version'], process.cwd());
  if (viewed.status !== 0) {
    throw new Error(`npm view failed: ${viewed.stderr}`);
  }
  return viewed.stdout.trim();
}

function tallyExplain(text: string): ExplainTally {
  const counts = new Map<string, number>();
  let verdictLine = '';
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (verdictLine === '' && trimmed.includes(':')) verdictLine = trimmed;
    const match = /^STA\d+\sx\d+$/.exec(trimmed);
    if (match === null) continue;
    const [code, count] = trimmed.split(' x');
    if (code === undefined || count === undefined) continue;
    counts.set(code, Number(count));
  }
  return { verdictLine, counts: [...counts.entries()] };
}

function main(): void {
  const version = packageVersion(process.argv);
  const work = join(tmpdir(), `claude-code-aot-${version}`);
  mkdirSync(work, { recursive: true });
  const packed = run('npm', ['pack', `${PACKAGE}@${version}`], work);
  if (packed.status !== 0) {
    throw new Error(`npm pack failed: ${packed.stderr}`);
  }
  const tarball = packed.stdout.trim().split('\n').at(-1) ?? '';
  const extracted = run('tar', ['-xzf', tarball], work);
  if (extracted.status !== 0) {
    throw new Error(`tar failed: ${extracted.stderr}`);
  }

  const here = dirname(fileURLToPath(import.meta.url));
  const repo = join(here, '..', '..');
  const stator = join(repo, 'packages/compiler/src/cli/main.ts');
  const cli = join(work, 'package/cli.js');
  const wrapper = join(work, 'package/cli-wrapper.cjs');
  const entry = existsSync(cli) ? cli : wrapper;
  const entryKind = existsSync(cli) ? 'cli.js' : 'cli-wrapper.cjs';
  const explained = run(
    'node',
    [stator, 'explain', entry, '--mode=js', '--node', '--no-config'],
    work,
  );
  const bunOut = join(work, 'claude-bun');
  const compiled = run('bun', ['build', '--compile', entry, '--outfile', bunOut], work);

  const report = {
    package: PACKAGE,
    version,
    entryKind,
    work,
    statorExplain: {
      status: explained.status,
      error: explained.error,
      tally: tallyExplain(explained.stdout),
    },
    bunBuild: {
      status: compiled.status,
      error: compiled.error,
      stderr: compiled.stderr.slice(0, 2000),
      outfile: bunOut,
    },
  };
  const outDir = join(here, 'results');
  mkdirSync(outDir, { recursive: true });
  const outFile = join(outDir, 'local.json');
  writeFileSync(outFile, `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${outFile}\n`);
  process.stdout.write(`${report.statorExplain.tally.verdictLine}\n`);
  process.stdout.write(`bun build status ${String(compiled.status)}\n`);
}

main();
