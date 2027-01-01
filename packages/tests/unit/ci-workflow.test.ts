// Regression locks for `.github/workflows/ci.yml` (pyrlyn/stator#339, #358). The file is generated
// from ci/cue by `cue export`, so its layout is fixed: no anchors, lists one item per line.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';
import {
  evaluateCorrectnessGate,
  MACOS_CORRECTNESS_JOB_IDS,
  REQUIRED_CORRECTNESS_JOB_IDS,
  REQUIRED_CORRECTNESS_STEPS,
  stepEvidence,
  type JobRun,
} from '../support/ci-correctness-gate.ts';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const CI_WORKFLOW = join(ROOT, '.github/workflows/ci.yml');

function workflowText(): string {
  return readFileSync(CI_WORKFLOW, 'utf8');
}

test('ci.yml does not skip tests via SKIP_CI_TESTS', () => {
  const nonComment = workflowText()
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');
  assert.doesNotMatch(nonComment, /SKIP_CI_TESTS/);
});

test('ci.yml runs the Zig suites on pull requests', () => {
  const workflow = workflowText();
  assert.match(workflow, /name: zig suites/);
  assert.match(workflow, /pnpm run zig-core:test/);
  assert.match(workflow, /pnpm run interp:test/);
  assert.match(workflow, /pnpm run test:zigdiff/);
});

test('ci.yml defines the full correctness gate job', () => {
  const workflow = workflowText();
  assert.match(workflow, /name: correctness gate/);
  assert.match(workflow, /scripts\/ci-correctness-gate\.ts/);
  const gateBlock = workflow.slice(workflow.indexOf('correctness-gate:'));
  assert.match(
    gateBlock.slice(0, gateBlock.indexOf('revert-on-failure:')),
    /- uses: actions\/checkout@/,
    'correctness gate must checkout before running the script',
  );
});

function jobBlock(workflow: string, id: string): string {
  const start = workflow.indexOf(`\n  ${id}:\n`);
  assert.notEqual(start, -1, `ci.yml has no job ${id}`);
  const rest = workflow.slice(start + 1);
  const end = rest.search(/\n  [a-z0-9-]+:\n/);
  return end === -1 ? rest : rest.slice(0, end);
}

function jobNeeds(workflow: string, id: string): string[] {
  const block = jobBlock(workflow, id);
  const single = /^    needs: ([a-z0-9-]+)$/m.exec(block);
  if (single?.[1] !== undefined) return [single[1]];
  const list = /^    needs:\n((?:      - [a-z0-9-]+\n)+)/m.exec(block);
  return [...(list?.[1] ?? '').matchAll(/- (.*)/g)].map((match) => match[1] ?? '');
}

test('ci.yml runs the lint job first, then Linux, then macOS and Windows', () => {
  const workflow = workflowText();
  assert.doesNotMatch(jobBlock(workflow, 'static'), /^    needs:/m);
  const linux = REQUIRED_CORRECTNESS_JOB_IDS.filter(
    (id) => !/^(static|test262-report|frontend-desktop|.*-macos)$/.test(id),
  );
  for (const id of [...linux, 'impact-select', 'compile-jobs-smoke', 'gcc-goldens']) {
    assert.deepEqual(jobNeeds(workflow, id), ['static'], id);
  }
  const stage2 = new Set(['static', 'test262-report', ...linux]);
  for (const id of ['frontend-desktop', ...MACOS_CORRECTNESS_JOB_IDS]) {
    assert.deepEqual(new Set(jobNeeds(workflow, id)), stage2, id);
  }
});

test('a failed job never cancels a push to main, which revert-on-failure judges', () => {
  const workflow = workflowText();
  const uses = workflow.match(/uses: pyrlyn\/ci\/\.github\/actions\/stop-run@/g) ?? [];
  const stopRun = /if: (.*)\n        uses: pyrlyn\/ci\/\.github\/actions\/stop-run@/g;
  const conditions = [...workflow.matchAll(stopRun)].map((match) => match[1]);
  assert.notEqual(uses.length, 0);
  assert.equal(conditions.length, uses.length, 'every stop-run step has a condition');
  assert.deepEqual(new Set(conditions), new Set(["failure() && github.event_name != 'push'"]));
  for (const [, value] of workflow.matchAll(/^      fail-fast: (.*)$/gm)) {
    assert.match(value ?? '', /github\.event_name != 'push'/);
  }
});

test('evaluateCorrectnessGate rejects skipped test jobs', () => {
  const needs: Record<string, { result: 'success' | 'skipped' }> = {};
  for (const id of REQUIRED_CORRECTNESS_JOB_IDS) {
    needs[id] = { result: 'success' };
  }
  needs['zig'] = { result: 'skipped' };
  const outcome = evaluateCorrectnessGate(needs, true);
  assert.equal(outcome.ok, false);
  if (!outcome.ok) {
    assert.ok(outcome.problems.some((line) => line.startsWith('zig:')));
  }
});

test('evaluateCorrectnessGate ignores macOS twins when MACOS_CI_DISABLED', () => {
  const needs: Record<string, { result: 'success' | 'skipped' }> = {};
  for (const id of REQUIRED_CORRECTNESS_JOB_IDS) {
    if ((MACOS_CORRECTNESS_JOB_IDS as readonly string[]).includes(id)) {
      needs[id] = { result: 'skipped' };
    } else {
      needs[id] = { result: 'success' };
    }
  }
  assert.deepEqual(evaluateCorrectnessGate(needs, true), { ok: true });
});

test('static checks Node coverage freshness before desktop jobs start', () => {
  const workflow = workflowText();
  const block = workflow.slice(
    workflow.indexOf('\n  static:'),
    workflow.indexOf('\n  frontend-coverage:'),
  );
  assert.match(block, /^      - run: pnpm run test:node-coverage$/m);
});

test('a missing, cancelled or skipped required job cannot pass the gate', () => {
  const needs = Object.fromEntries(
    REQUIRED_CORRECTNESS_JOB_IDS.filter((id) => id !== 'test262-report').map((id) => [
      id,
      { result: 'success' as const },
    ]),
  );
  assert.deepEqual(evaluateCorrectnessGate(needs, false), {
    ok: false,
    problems: ['test262-report: missing from needs'],
  });
  for (const result of ['cancelled', 'skipped', 'failure'] as const) {
    assert.deepEqual(evaluateCorrectnessGate({ ...needs, 'test262-report': { result } }, false), {
      ok: false,
      problems: [`test262-report: ${result}`],
    });
  }
});

/** A run in which every required step succeeded, as the jobs API returns it. */
function completeRun(): JobRun[] {
  return REQUIRED_CORRECTNESS_STEPS.map(({ job, steps }) => ({
    name: job,
    conclusion: 'success',
    steps: ['Set up job', ...steps].map((name) => ({ name, conclusion: 'success' })),
  }));
}

function notSuccessful(jobs: readonly JobRun[], macosCiDisabled = false): string[] {
  return stepEvidence(jobs, macosCiDisabled)
    .filter(({ result }) => result !== 'success')
    .map(({ job, step, result }) => `${job}: ${step}: ${result}`);
}

test('every step the correctness gate asks for exists in ci.yml under that job', () => {
  const workflow = workflowText();
  const blocks = REQUIRED_CORRECTNESS_JOB_IDS.map((id) => jobBlock(workflow, id));
  for (const { job, steps } of REQUIRED_CORRECTNESS_STEPS) {
    const [, base = job, leg] = /^(.*?) \((.*)\)$/.exec(job) ?? [];
    const [platform, arch] = leg?.split('/') ?? [];
    const block = blocks.find((text) => {
      const name = /^    name: (.*)$/m.exec(text)?.[1] ?? '';
      if (name === job) return true;
      if (leg === undefined || !name.startsWith(`${base} (`) || !name.includes('matrix.')) {
        return false;
      }
      return leg.startsWith('shard')
        ? new RegExp(`^          - ${String(leg.split(/[ /]/)[1])}$`, 'm').test(text)
        : // One leg per line pair, or the JSON list of the legs that depend on MACOS_CI_DISABLED.
          text.includes(`- platform: ${String(platform)}\n            arch: ${String(arch)}\n`) ||
            text.includes(`{"platform": "${String(platform)}", "arch": "${String(arch)}"`);
    });
    assert.ok(block !== undefined, `ci.yml has no job "${job}"`);
    for (const step of steps) {
      const line = step.startsWith('Run pnpm') ? `- run: ${step.slice(4)}` : `- name: ${step}`;
      assert.ok(block.split('\n').includes(`      ${line}`), `${job} has no step "${step}"`);
    }
  }
});

test('a green job whose test step was skipped cannot pass the gate (#358)', () => {
  const jobs = completeRun();
  assert.deepEqual(notSuccessful(jobs), []);
  const zig = jobs.findIndex(({ name }) => name === 'zig suites');
  jobs[zig] = {
    name: 'zig suites',
    conclusion: 'success',
    steps: [
      { name: 'tests skipped (SKIP_CI_TESTS)', conclusion: 'success' },
      { name: 'Run pnpm run zig-core:test', conclusion: 'skipped' },
      { name: 'Run pnpm run interp:test', conclusion: 'success' },
      { name: 'Stator Transpiler suites', conclusion: 'success' },
    ],
  };
  jobs.splice(
    jobs.findIndex(({ name }) => name === 'asan (linux/x64)'),
    1,
  );
  assert.deepEqual(notSuccessful(jobs), [
    'asan (linux/x64): Run pnpm run test:asan: missing job',
    'zig suites: Run pnpm run zig-core:test: skipped',
    'zig suites: Run pnpm run test:zigdiff: missing step',
  ]);
});

test('step evidence reads a called workflow and drops only macOS when it is disabled', () => {
  const called = completeRun().map((job) => ({ ...job, name: `ci / ${job.name}` }));
  assert.deepEqual(notSuccessful(called), []);
  const withoutMacos = called.filter(({ name }) => !name.includes('macos'));
  assert.deepEqual(notSuccessful(withoutMacos, true), []);
  assert.equal(
    notSuccessful(withoutMacos).every((line) => line.includes('(macos/arm64)')),
    true,
  );
});

test('the correctness gate job may list the jobs of its own run', () => {
  const block = jobBlock(workflowText(), 'correctness-gate');
  assert.match(block, /^      actions: read$/m);
  assert.match(block, /^          GITHUB_TOKEN: \$\{\{ github\.token \}\}$/m);
});
