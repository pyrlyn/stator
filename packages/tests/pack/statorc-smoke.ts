/* Install-surface smoke (pyrlyn/stator#359): stage and `npm pack` `statorc` and `vite-stator`,
 * install both tarballs outside the workspace, exercise the CLI, `statorc/api` and the Vite plugin,
 * and run the two Zig commands from a prefix outside the checkout. Does not publish anything. */
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync, type SpawnSyncReturns } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  mkdtempDisposableSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { arch, platform, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nodePath } from '../support/node-path.ts';

const NPM = join(dirname(process.execPath), 'npm');
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const COMPILER_PKG = join(REPO, 'packages', 'compiler');
const RUNTIME = join(REPO, 'packages', 'runtime');
const STD = join(REPO, 'packages', 'std');
const NODE_PKG = join(REPO, 'packages', 'node');
const VITE_PKG = join(REPO, 'packages', 'vite-stator');
const TSC = join(COMPILER_PKG, 'node_modules', 'typescript', 'bin', 'tsc');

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

/** Both must end normally and print the same bytes. */
function runLikeNode(program: string, args: string[], entry: string, cwd: string) {
  const opts = { cwd, env, encoding: 'utf8' } as const;
  const oracle = spawnSync(nodePath(), [entry], opts);
  const actual = spawnSync(program, args, opts);
  if (
    oracle.status !== 0 ||
    actual.status !== 0 ||
    actual.stdout !== oracle.stdout ||
    actual.stderr !== oracle.stderr
  )
    throw new Error(
      `${entry}: Node ${String(oracle.status)} ${oracle.stdout} ${oracle.stderr}, ${program} ${String(actual.status)} ${actual.stdout} ${actual.stderr}`,
    );
  return actual;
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

type Manifest = { exports: Record<string, unknown>; dependencies: Record<string, string> };

/** Packs a stage directory. Only the staged manifest points at compiled JS. The installed tarball
 * stays unmodified. */
function pack(
  source: string,
  destination: string,
  fill: (stage: string) => void,
  edit: (pkg: Manifest) => void,
): string {
  using stage = mkdtempDisposableSync(join(tmpdir(), 'stator-stage-'));
  fill(stage.path);
  const pkg = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8')) as Manifest;
  edit(pkg);
  writeFileSync(join(stage.path, 'package.json'), JSON.stringify(pkg));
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

/** `tsc -p` of a workspace package with its output sent to the stage. */
function emitPackage(pkg: string, outDir: string, flags: string[]): void {
  const project = ['-p', join(pkg, 'tsconfig.json'), '--outDir', outDir, '--sourceMap', 'false'];
  run(process.execPath, [TSC, ...project, '--declaration', ...flags], REPO);
}

function packTarballs(destination: string) {
  const statorc = pack(
    COMPILER_PKG,
    destination,
    (stage) => {
      stageBundles(stage);
      emitPackage(COMPILER_PKG, join(stage, 'dist'), ['--emitDeclarationOnly']);
    },
    (pkg) => {
      pkg.exports['./api'] = { types: './dist/api.d.ts', default: './dist/api.js' };
    },
  );
  // Node strips no types below node_modules, so the package's `src/index.ts` cannot load there.
  const viteStator = pack(
    VITE_PKG,
    destination,
    (stage) =>
      emitPackage(VITE_PKG, join(stage, 'dist'), [
        '--noEmit',
        'false',
        '--rootDir',
        join(VITE_PKG, 'src'),
      ]),
    (pkg) => {
      pkg.exports['.'] = { types: './dist/index.d.ts', default: './dist/index.js' };
      pkg.dependencies['statorc'] = '0.0.0';
    },
  );
  return { statorc, viteStator };
}

function smokeInstalled(tarballs: string[]) {
  using work = mkdtempDisposableSync(join(tmpdir(), 'statorc-pack-smoke-'));
  const project = work.path;
  writeFileSync(
    join(project, 'package.json'),
    JSON.stringify({ name: 'smoke', type: 'module', private: true }),
  );
  const vite = (
    JSON.parse(readFileSync(join(VITE_PKG, 'package.json'), 'utf8')) as {
      devDependencies: { vite: string };
    }
  ).devDependencies.vite;
  const install = ['install', '--no-save', '--no-audit', '--no-fund'];
  run(NPM, [...install, ...tarballs, `vite@${vite}`], project);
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
  writeFileSync(
    join(project, 'label.ts'),
    'export function label(name: string): string {\n  return `entry: ${name}`;\n}\n',
  );
  writeFileSync(
    join(project, 'node.js'),
    'import { basename } from "node:path";\nimport { label } from "./label.ts";\nconsole.log(label(basename("/srv/app/server.js")));\n',
  );
  const apiCases = [
    ['eval.js', 'dynamic', false],
    ['mixed/main.ts', 'mixed-app', false],
    ['negative.ts', 'negative', false],
    ['node.js', 'node-app', true],
  ] as const;
  const probe = `
    import { compile } from 'statorc/api';
    for (const [entry, out, node] of JSON.parse(process.argv[1])) {
      const result = await compile({entry, mode: 'js', out, node});
      if (!result.ok) throw new Error(JSON.stringify(result));
    }
  `;
  run(process.execPath, ['--input-type=module', '-e', probe, JSON.stringify(apiCases)], project);

  const cases = [['main.ts', 'app'], ...apiCases] as const;
  const executions = cases.map(([entry, name]) => {
    const path = join(project, name);
    if (name !== 'negative') return execution(entry, path, runLikeNode(path, [], entry, project));
    const actual = spawnSync(path, [], { cwd: project, env, encoding: 'utf8' });
    if (
      actual.signal !== 'SIGABRT' ||
      actual.stdout !== '' ||
      !/STA2001.*negative\.ts:2:19/.test(actual.stderr)
    )
      throw new Error(`expected STA2001, got ${actual.stderr}`);
    return execution(entry, path, actual);
  });
  executions.push(smokeVite(project));
  checkTypes(project);
  checkMissingArchive(project, cli);
  return executions;
}

function execution(entry: string, path: string, result: SpawnSyncReturns<string>) {
  const { stdout, stderr, status: exit, signal } = result;
  return { entry, binary: basename(path), sha256: sha256(path), stdout, stderr, exit, signal };
}

/** `vite build` of `examples/vite` through the installed plugin. */
function smokeVite(project: string) {
  const example = join(REPO, 'examples', 'vite');
  const app = join(project, 'vite-app');
  for (const name of ['src', 'vite.config.ts'])
    cpSync(join(example, name), join(app, name), { recursive: true });
  cpSync(join(example, 'greeting'), join(app, 'node_modules', 'greeting'), { recursive: true });
  writeFileSync(join(app, 'package.json'), JSON.stringify({ type: 'module', private: true }));
  run(join(project, 'node_modules', '.bin', 'vite'), ['build'], app);
  const path = join(app, 'dist', 'hello');
  return execution('vite-app/src/main.js', path, runLikeNode(path, [], 'src/main.js', app));
}

/** The published declarations, read by the TypeScript that `statorc` brings along. */
function checkTypes(project: string): void {
  cpSync(join(HERE, 'fixture', 'types'), join(project, 'types'), { recursive: true });
  const tsc = join(project, 'node_modules', 'typescript', 'bin', 'tsc');
  run(process.execPath, [tsc, '-p', join(project, 'types')], project);
}

/** An install that lost an archive names it. Last, because it breaks the install. */
function checkMissingArchive(project: string, cli: string): void {
  const archive = join('runtime', 'build', 'libjsrt.a');
  const installed = join(project, 'node_modules', 'statorc', archive);
  renameSync(installed, `${installed}.moved`);
  const args = ['build', 'main.ts', '-o', 'unlinked', '--mode=ts'];
  const result = spawnSync(cli, args, { cwd: project, env, encoding: 'utf8' });
  if (
    result.status !== 1 ||
    !result.stderr.includes('STA0011 runtime archive not found at') ||
    !result.stderr.includes(archive) ||
    existsSync(join(project, 'unlinked'))
  )
    throw new Error(`expected STA0011, got ${String(result.status)} ${result.stderr}`);
}

/** Builds the two Zig commands into a prefix outside the checkout and runs each from there. */
function smokeZigCommands(): Record<string, { sha256: string; stdout: string }> {
  using prefix = mkdtempDisposableSync(join(tmpdir(), 'stator-zig-'));
  const build = (pkg: string, ...steps: string[]): void =>
    run(
      'zig',
      ['build', ...steps, '-Doptimize=ReleaseSafe', '--prefix', prefix.path],
      join(REPO, 'packages', pkg),
    );
  build('transpiler');
  build('engine', 'cli');

  const project = join(prefix.path, 'project');
  mkdirSync(project);
  cpSync(join(HERE, 'fixture', 'main.ts'), join(project, 'main.ts'));
  writeFileSync(
    join(project, 'engine.js'),
    'const squares = [1, 2, 3].map((n) => n * n);\nconsole.log(squares.join(","));\n',
  );
  writeFileSync(
    join(project, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        module: 'esnext',
        target: 'es2022',
        types: [],
        outDir: 'out',
      },
      files: ['main.ts'],
    }),
  );
  const transpiler = join(prefix.path, 'bin', 'stator-transpiler');
  const engine = join(prefix.path, 'bin', 'stator-engine');
  // The command carries no TypeScript library: it takes the one installed in the project, or says so.
  const bare = spawnSync(transpiler, ['build', '-p', project], { env, encoding: 'utf8' });
  if (bare.status !== 1 || !`${bare.stdout}${bare.stderr}`.includes('cannot find lib.d.ts'))
    throw new Error(`expected a missing library, got ${String(bare.status)} ${bare.stderr}`);
  cpSync(dirname(dirname(TSC)), join(project, 'node_modules', 'typescript'), { recursive: true });
  run(transpiler, ['build', '-p', project], project);
  const emitted = runLikeNode(process.execPath, [join('out', 'main.js')], 'main.ts', project);
  const script = runLikeNode(engine, ['run', 'engine.js'], 'engine.js', project);
  return {
    transpiler: { sha256: sha256(transpiler), stdout: emitted.stdout },
    engine: { sha256: sha256(engine), stdout: script.stdout },
  };
}

function tarballRecord(path: string) {
  return { path, sha256: sha256(path) };
}

function main(): void {
  run('pnpm', ['run', 'build'], REPO);
  const { statorc, viteStator } = packTarballs(mkdtempSync(join(tmpdir(), 'statorc-artifact-')));
  const executions = smokeInstalled([statorc, viteStator]);
  const report = {
    recordedAt: new Date().toISOString(),
    host: `${platform()}/${arch()}`,
    statorc: tarballRecord(statorc),
    viteStator: tarballRecord(viteStator),
    executions,
    zigCommands: smokeZigCommands(),
  };
  writeFileSync(join(HERE, 'last-smoke.json'), `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`pack-smoke: ok (${statorc}, ${viteStator})\n`);
}

main();
