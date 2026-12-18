/* Install-surface smoke for `statorc` (pyrlyn/stator#359): stage native bundles, `npm pack`,
 * install the tarball outside the workspace, and exercise the CLI and `statorc/api`. Does not
 * publish to a registry. */
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { arch, platform, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const COMPILER_PKG = join(REPO, 'packages', 'compiler');
const RUNTIME = join(REPO, 'packages', 'runtime');
const STD = join(REPO, 'packages', 'std');
const NODE_PKG = join(REPO, 'packages', 'node');

const STAGE_NAMES = ['runtime', 'std', 'node'] as const;

function run(command: string, args: string[], cwd: string): void {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8' });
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

function stageBundles(): void {
  requirePath(join(RUNTIME, 'build', 'libjsrt.a'), 'run pnpm run runtime first');
  requirePath(join(STD, 'build', 'libjsrt_std.a'), 'run pnpm run runtime first');
  requirePath(
    join(REPO, 'packages', 'engine', 'build', 'lib', 'libjsrt_interp.a'),
    'run pnpm run runtime first',
  );

  for (const name of STAGE_NAMES) {
    const dest = join(COMPILER_PKG, name);
    rmSync(dest, { recursive: true, force: true });
  }

  const runtimeDest = join(COMPILER_PKG, 'runtime');
  cpSync(join(RUNTIME, 'include'), join(runtimeDest, 'include'), { recursive: true });
  const runtimeBuild = join(runtimeDest, 'build');
  mkdirSync(runtimeBuild, { recursive: true });
  cpSync(join(RUNTIME, 'build', 'libjsrt.a'), join(runtimeBuild, 'libjsrt.a'));
  cpSync(join(RUNTIME, 'build', 'link-flags.txt'), join(runtimeBuild, 'link-flags.txt'));
  cpSync(join(STD, 'src'), join(COMPILER_PKG, 'std', 'src'), { recursive: true });
  const stdBuild = join(COMPILER_PKG, 'std', 'build');
  mkdirSync(stdBuild, { recursive: true });
  cpSync(join(STD, 'build', 'libjsrt_std.a'), join(stdBuild, 'libjsrt_std.a'));
  cpSync(join(NODE_PKG, 'src'), join(COMPILER_PKG, 'node', 'src'), { recursive: true });
}

function cleanBundles(): void {
  for (const name of STAGE_NAMES) {
    rmSync(join(COMPILER_PKG, name), { recursive: true, force: true });
  }
}

/** The workspace keeps `statorc/api` on source; a packed install must resolve compiled JS only. */
function withPackedManifest<T>(run: () => T): T {
  const pkgPath = join(COMPILER_PKG, 'package.json');
  const original = readFileSync(pkgPath, 'utf8');
  const parsed: { exports?: Record<string, string> } = JSON.parse(original) as {
    exports?: Record<string, string>;
  };
  const packed = {
    ...parsed,
    exports: {
      './api': './dist/api.js',
      './package.json': './package.json',
    },
  };
  writeFileSync(pkgPath, `${JSON.stringify(packed, null, 2)}\n`);
  try {
    return run();
  } finally {
    writeFileSync(pkgPath, original);
  }
}

function packTarball(): string {
  return withPackedManifest(() => {
    const out = execFileSync('npm', ['pack', '--pack-destination', tmpdir()], {
      cwd: COMPILER_PKG,
      encoding: 'utf8',
    }).trim();
    const file = out.split('\n').at(-1)?.trim() ?? out;
    if (!file.endsWith('.tgz')) throw new Error(`npm pack returned unexpected output: ${out}`);
    return join(tmpdir(), file);
  });
}

function smokeInstalled(tarball: string): void {
  const project = mkdtempSync(join(tmpdir(), 'statorc-pack-smoke-'));
  try {
    writeFileSync(
      join(project, 'package.json'),
      JSON.stringify({ name: 'smoke', type: 'module', private: true }),
    );
    run('npm', ['install', '--no-save', tarball], project);
    run('npx', ['--yes', 'stator', '--help'], project);
    const apiProbe = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        "import('statorc/api').then(m => console.log(typeof m.compile))",
      ],
      { cwd: project, encoding: 'utf8' },
    );
    if (apiProbe.status !== 0 || apiProbe.stdout.trim() !== 'function') {
      throw new Error(`statorc/api import failed: ${apiProbe.stderr || apiProbe.stdout}`);
    }
    const fixture = join(REPO, 'packages', 'tests', 'pack', 'fixture');
    cpSync(join(fixture, 'main.ts'), join(project, 'main.ts'));
    const out = join(project, 'app');
    run('npx', ['stator', 'build', 'main.ts', '-o', out, '--mode=ts'], project);
    run(out, [], project);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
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
  stageBundles();
  try {
    const tarball = packTarball();
    smokeInstalled(tarball);
    const report = {
      recordedAt: new Date().toISOString(),
      host: `${platform()}/${arch()}`,
      statorcTarball: tarball,
      zigCLIs: recordZigCLIs(),
    };
    const reportPath = join(REPO, 'packages', 'tests', 'pack', 'last-smoke.json');
    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    process.stdout.write(`pack-smoke: ok (${tarball})\n`);
  } finally {
    cleanBundles();
  }
}

main();
