/* Install-surface smoke for `statorc` (pyrlyn/stator#359): stage native bundles, `npm pack`,
 * install the tarball outside the workspace, and exercise the CLI and `statorc/api`. Does not
 * publish to a registry. */
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  mkdtempDisposableSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { arch, platform, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nodePath } from '../support/node-path.ts';

const NPM = join(dirname(process.execPath), 'npm');
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const COMPILER_PKG = join(REPO, 'packages', 'compiler');
const RUNTIME = join(REPO, 'packages', 'runtime');
const STD = join(REPO, 'packages', 'std');
const NODE_PKG = join(REPO, 'packages', 'node');

const env = { ...process.env };
for (const key of [
  'STATOR_RUNTIME_ROOT',
  'STATOR_STD_ROOT',
  'STATOR_ENGINE_ROOT',
  'STATOR_NODE_ROOT',
  'NODE_PATH',
])
  delete env[key];

function sha256(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function run(command: string, args: string[], cwd: string): void {
  const result = spawnSync(command, args, { cwd, env, encoding: 'utf8' });
  if (result.status !== 0) {
    const detail = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
    process.stderr.write(detail.length > 0 ? `${detail}\n` : '');
    throw new Error(`${command} ${args.join(' ')} failed with ${String(result.status)}`);
  }
  if (result.stdout.length > 0) process.stdout.write(result.stdout);
}

function requirePath(path: string, hint: string): void {
  if (!existsSync(path)) throw new Error(`missing ${path}: ${hint}`);
}

function stageBundles(stage: string): void {
  requirePath(join(RUNTIME, 'build', 'libjsrt.a'), 'run pnpm run runtime first');
  requirePath(join(STD, 'build', 'libjsrt_std.a'), 'run pnpm run runtime first');
  requirePath(
    join(REPO, 'packages', 'engine', 'build', 'lib', 'libjsrt_interp.a'),
    'run pnpm run runtime first',
  );

  for (const name of ['bin', 'dist', 'schema']) {
    cpSync(join(COMPILER_PKG, name), join(stage, name), { recursive: true });
  }
  const archive = 'engine/build/lib/libjsrt_interp.a';
  cpSync(join(REPO, 'packages', archive), join(stage, archive));
  const runtimeDest = join(stage, 'runtime');
  cpSync(join(RUNTIME, 'include'), join(runtimeDest, 'include'), { recursive: true });
  const runtimeBuild = join(runtimeDest, 'build');
  mkdirSync(runtimeBuild, { recursive: true });
  cpSync(join(RUNTIME, 'build', 'libjsrt.a'), join(runtimeBuild, 'libjsrt.a'));
  cpSync(join(RUNTIME, 'build', 'link-flags.txt'), join(runtimeBuild, 'link-flags.txt'));
  cpSync(join(STD, 'src'), join(stage, 'std', 'src'), { recursive: true });
  const stdBuild = join(stage, 'std', 'build');
  mkdirSync(stdBuild, { recursive: true });
  cpSync(join(STD, 'build', 'libjsrt_std.a'), join(stdBuild, 'libjsrt_std.a'));
  cpSync(join(NODE_PKG, 'src'), join(stage, 'node', 'src'), { recursive: true });
}

/** Only the staged manifest points at compiled JS. The installed tarball stays unmodified. */
function packTarball(): string {
  using stage = mkdtempDisposableSync(join(tmpdir(), 'statorc-stage-'));
  stageBundles(stage.path);
  const pkg = JSON.parse(readFileSync(join(COMPILER_PKG, 'package.json'), 'utf8')) as {
    exports: Record<string, string>;
  };
  pkg.exports['./api'] = './dist/api.js';
  writeFileSync(join(stage.path, 'package.json'), JSON.stringify(pkg));
  const destination = mkdtempSync(join(tmpdir(), 'statorc-artifact-'));
  const file = execFileSync(NPM, ['pack', '--pack-destination', destination], {
    cwd: stage.path,
    encoding: 'utf8',
  })
    .trim()
    .split('\n')
    .at(-1);
  if (!file?.endsWith('.tgz')) throw new Error('npm pack returned no tarball');
  return join(destination, file);
}

function smokeInstalled(tarball: string) {
  using work = mkdtempDisposableSync(join(tmpdir(), 'statorc-pack-smoke-'));
  const project = work.path;
  writeFileSync(
    join(project, 'package.json'),
    JSON.stringify({ name: 'smoke', type: 'module', private: true }),
  );
  run(NPM, ['install', '--no-save', '--no-audit', '--no-fund', tarball], project);
  const cli = join(project, 'node_modules', '.bin', 'stator');
  run(cli, ['--help'], project);
  cpSync(join(HERE, 'fixture', 'main.ts'), join(project, 'main.ts'));
  run(cli, ['build', 'main.ts', '-o', 'app', '--mode=ts'], project);

  // Force a real interpreter link and a JS-to-TS import through the installed API.
  const golden = join(HERE, '..', 'golden', 'js');
  cpSync(join(golden, 'eval_indirect.js'), join(project, 'eval.js'));
  cpSync(join(golden, 'mixed_graph'), join(project, 'mixed'), { recursive: true });
  cpSync(join(golden, 'boundary_call_return', 'lib.js'), join(project, 'lib.js'));
  writeFileSync(
    join(project, 'negative.ts'),
    'import { pick } from "./lib.js";\nconst x: number = pick(false);\nconsole.log(x);\n',
  );
  const apiCases = [
    ['eval.js', 'dynamic'],
    ['mixed/main.ts', 'mixed-app'],
    ['negative.ts', 'negative'],
  ] as const;
  const probe = `
    import { compile } from 'statorc/api';
    for (const [entry, out] of JSON.parse(process.argv[1])) {
      const result = await compile({entry, mode: 'js', out});
      if (!result.ok) throw new Error(JSON.stringify(result));
    }
  `;
  run(process.execPath, ['--input-type=module', '-e', probe, JSON.stringify(apiCases)], project);

  const cases = [['main.ts', 'app'], ...apiCases] as const;
  return cases.map(([entry, name]) => {
    const path = join(project, name);
    const opts = { cwd: project, env, encoding: 'utf8' } as const;
    const oracle = spawnSync(nodePath(), [entry], opts);
    const actual = spawnSync(path, [], opts);
    if (name === 'negative') {
      if (
        actual.signal !== 'SIGABRT' ||
        actual.stdout !== '' ||
        !/STA2001.*negative\.ts:2:19/.test(actual.stderr)
      )
        throw new Error(`expected STA2001, got ${actual.stderr}`);
    } else if (
      oracle.status !== 0 ||
      actual.status !== 0 ||
      actual.stdout !== oracle.stdout ||
      actual.stderr !== oracle.stderr
    )
      throw new Error(
        `${name}: Node ${String(oracle.status)} ${oracle.stdout} ${oracle.stderr}, native ${String(actual.status)} ${actual.stdout} ${actual.stderr}`,
      );
    return {
      entry,
      binary: name,
      sha256: sha256(path),
      stdout: actual.stdout,
      stderr: actual.stderr,
      exit: actual.status,
      signal: actual.signal,
    };
  });
}

function zigCliHeadline(bin: string, helpArgs: string[]): string {
  const help = spawnSync(bin, helpArgs, { encoding: 'utf8' });
  if (help.status === 0) {
    return (help.stdout || help.stderr).split('\n')[0]?.trim() ?? 'ok';
  }
  const text = (help.stderr || help.stdout).trim();
  return text.split('\n')[0]?.trim() ?? 'present';
}

function recordZigCLIs(): Record<string, string> {
  const transpiler = join(REPO, 'packages', 'transpiler', 'zig-out', 'bin', 'stator-transpiler');
  const engine = join(REPO, 'packages', 'engine', 'build', 'bin', 'stator-engine');
  const out: Record<string, string> = {};
  if (existsSync(transpiler)) {
    // stator-transpiler has no --help; usage is printed on an unknown command.
    out.transpiler = zigCliHeadline(transpiler, ['--help']);
  }
  if (existsSync(engine)) {
    out.engine = zigCliHeadline(engine, ['--help']);
  }
  return out;
}

function main(): void {
  run('pnpm', ['run', 'build'], REPO);
  const tarball = packTarball();
  const executions = smokeInstalled(tarball);
  const report = {
    recordedAt: new Date().toISOString(),
    host: `${platform()}/${arch()}`,
    statorcTarball: tarball,
    sha256: sha256(tarball),
    executions,
    zigCLIs: recordZigCLIs(),
  };
  writeFileSync(join(HERE, 'last-smoke.json'), `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`pack-smoke: ok (${tarball})\n`);
}

main();
