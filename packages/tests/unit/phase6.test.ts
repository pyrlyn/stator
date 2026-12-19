import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';
import { build, withDiagnosticCapture } from '../../compiler/src/cli/build.ts';
import { generateProgram, XorShift32 } from '../differential/generate.ts';
import { minimizeProgram } from '../differential/minimize.ts';
import { featureStatus } from '../test262/features.ts';
import { classify, parseFrontmatter, scheduleSkipCode } from '../test262/run.ts';

test('differential generation is deterministic and mode-specific', () => {
  assert.equal(generateProgram(42, 'ts'), generateProgram(42, 'ts'));
  assert.notEqual(generateProgram(42, 'ts'), generateProgram(42, 'js'));
  assert.notEqual(new XorShift32(1).next(), new XorShift32(2).next());
  assert.match(generateProgram(42, 'ts'), /number\[\]/);
  assert.match(generateProgram(42, 'js'), /var n/);
});

test('differential minimizer preserves the reported predicate', () => {
  const source = 'const unused = 1;\nconsole.log(123);\n';
  const minimized = minimizeProgram(source, (candidate) => candidate.includes('console.log'));
  assert.match(minimized, /console\.log/);
  assert.ok(minimized.length < source.length);
});

test('Test262 frontmatter accepts standard headers after license comments and rejects unknown keys', () => {
  const metadata = parseFrontmatter(
    [
      '// Copyright Test262 contributors.',
      '',
      '/*---',
      'es5id: 15.4',
      ' description: >',
      '  A description may span several lines.',
      'info: |',
      '  An indented note may contain a colon: without becoming a key.',
      'author: Test262',
      'features:',
      '  - Array',
      'includes: [compareArray.js]',
      'flags: [raw]',
      'locale: [en, de]',
      'negative:',
      '  phase: parse',
      '  type: SyntaxError',
      '---*/',
      '',
    ].join('\n'),
    'sample.js',
  );
  assert.deepEqual(metadata.features, ['Array']);
  assert.deepEqual(metadata.includes, ['compareArray.js']);
  assert.deepEqual(metadata.locale, ['en', 'de']);
  assert.deepEqual(metadata.negative, { phase: 'parse', type: 'SyntaxError' });
  assert.throws(
    () => parseFrontmatter('/*---\nunknown: true\n---*/', 'bad.js'),
    /unknown frontmatter key/,
  );
});

test('Test262 counts a not-yet build as schedule, and anything else as a failure', () => {
  // §1.3 keeps the never and not-yet ranges disjoint so a test can tell intent from schedule; a
  // build the compiler declines to do YET is a skip attributed to that code, exactly as step 4
  // already treats a not-yet on a negative test.
  assert.equal(scheduleSkipCode('a.js:1:1 STA1214 [js] not yet'), 'STA1214');
  assert.equal(scheduleSkipCode('a.js:1:1 STA1216 x\na.js:2:1 STA1207 y'), 'STA1207');
  // One non-schedule code anywhere in the build makes the whole build a real refusal: the skip
  // bucket must not be able to swallow a checker error or a never diagnostic.
  assert.equal(scheduleSkipCode('a.js:1:1 STA1214 x\na.js:2:1 STA0012 y'), undefined);
  assert.equal(scheduleSkipCode('a.js:1:1 STA1101 [ts] eval is never supported'), undefined);
  assert.equal(scheduleSkipCode('clang: error: no such file'), undefined);
});

test('Test262 feature mapping is explicit', () => {
  assert.equal(featureStatus('Array')?.kind, 'supported');
  assert.equal(featureStatus('BigInt')?.kind, 'supported');
  assert.equal(featureStatus('ArrayBuffer')?.kind, 'not-yet');
  assert.equal(featureStatus('__proto__')?.kind, 'not-yet');
  const proxy = featureStatus('Proxy');
  assert.equal(proxy?.kind, 'not-yet');
  assert.equal(proxy?.kind === 'not-yet' ? proxy.code : undefined, 'STA1203');
  assert.equal(featureStatus('made-up-tag'), undefined);
});

test('classify skips unsupported features and flags without compiling', () => {
  const dir = mkdtempSync(join(tmpdir(), 'stator-classify-'));
  const skippedFeature = join(dir, 'feat.js');
  writeFileSync(
    skippedFeature,
    ['/*---', 'description: skip me', 'features: [async-generators]', '---*/', ''].join('\n'),
    'utf8',
  );
  const feature = classify(skippedFeature, dir);
  assert.equal(feature.action, 'skip');
  if (feature.action === 'skip') {
    assert.equal(feature.result.verdict, 'skipped');
    assert.match(feature.result.reason ?? '', /STA1201/);
  }

  const skippedFlag = join(dir, 'flag.js');
  writeFileSync(
    skippedFlag,
    ['/*---', 'description: skip me', 'flags: [CanBlockIsFalse]', '---*/', ''].join('\n'),
    'utf8',
  );
  const flag = classify(skippedFlag, dir);
  assert.equal(flag.action, 'skip');
  if (flag.action === 'skip') {
    assert.equal(flag.result.verdict, 'skipped');
    assert.match(flag.result.reason ?? '', /flag CanBlockIsFalse/);
  }

  const runnable = join(dir, 'ok.js');
  writeFileSync(
    runnable,
    ['/*---', 'description: run me', 'features: [Array]', '---*/', 'void 0;', ''].join('\n'),
    'utf8',
  );
  const run = classify(runnable, dir);
  assert.equal(run.action, 'run');
  if (run.action === 'run') assert.deepEqual(run.metadata.features, ['Array']);
});

test('withDiagnosticCapture stores plain diagnostic text instead of printing via ink', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'stator-capture-'));
  const entry = join(dir, 'bad.ts');
  // `eval` is never in ts mode (STA1101); js mode hands it to the interpreter.
  writeFileSync(entry, 'eval("1");\n', 'utf8');
  const out = join(dir, 'out');
  const { result, stderr } = await withDiagnosticCapture(() =>
    build({ entry, out, mode: 'ts', emitCOnly: false, keepC: false }),
  );
  assert.equal(result, 1);
  assert.match(stderr, /STA1101/);
  assert.ok(!stderr.includes('\u001b['), 'capture must not contain ANSI from ink');
});

test('Test262 aggregate requires every pinned shard even when the pass ratchet is met', () => {
  const root = mkdtempSync(join(tmpdir(), 'stator-shards-'));
  const runner = new URL('../test262/run.ts', import.meta.url);
  const { commit } = JSON.parse(readFileSync(new URL('pin.json', runner), 'utf8')) as {
    commit: string;
  };
  const { passed } = JSON.parse(readFileSync(new URL('ratchet.json', runner), 'utf8')) as {
    passed: number;
  };
  const aggregate = () =>
    spawnSync(process.execPath, [fileURLToPath(runner), '--aggregate', root], {
      encoding: 'utf8',
      env: { ...process.env, STATOR_TEST262_WRITE_RESULTS: '0' },
    });
  try {
    const sub = join(root, 'other');
    mkdirSync(sub);
    const results = Array.from({ length: passed }, (_, index) => ({
      path: `case-${String(index)}.js`,
      verdict: 'passed',
      features: [],
    }));
    writeFileSync(join(root, 'results-1-of-2.json'), JSON.stringify({ commit, results }));
    const duplicate = join(sub, 'results-1-of-2.json');
    const second = join(sub, 'results-2-of-2.json');
    const body = JSON.stringify({
      commit,
      results: [{ path: 'other.js', verdict: 'passed', features: [] }],
    });
    writeFileSync(duplicate, body);
    const bad = aggregate();
    assert.equal(bad.status, 1, bad.stdout);
    assert.match(bad.stderr, /missing shard.*2/);
    rmSync(duplicate);
    writeFileSync(second, JSON.stringify({ commit, results: [] }));
    assert.match(aggregate().stderr, /nonempty results/);
    writeFileSync(second, JSON.stringify({ commit: 'stale', results }));
    assert.match(aggregate().stderr, /expected Test262 commit/);
    writeFileSync(second, body);
    const good = aggregate();
    assert.equal(good.status, 0, good.stderr);
    assert.match(good.stdout, /merged 2 shard/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
