// CI workflow entry: fail when any full-correctness job, or a test step inside one, was skipped,
// cancelled, or red. Job results come from `needs`, step results from the run's own jobs.
import { appendFileSync } from 'node:fs';
import {
  evaluateCorrectnessGate,
  stepEvidence,
  type JobRun,
  type NeedEntry,
} from '../packages/tests/support/ci-correctness-gate.ts';

function parseNeeds(raw: string): Record<string, NeedEntry> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    console.error('ci-correctness-gate: NEEDS_JSON is not valid JSON');
    process.exit(1);
  }
  if (typeof parsed !== 'object' || parsed === null) {
    console.error('ci-correctness-gate: NEEDS_JSON must be an object');
    process.exit(1);
  }
  const needs: Record<string, NeedEntry> = {};
  for (const [id, value] of Object.entries(parsed)) {
    if (
      typeof value !== 'object' ||
      value === null ||
      !('result' in value) ||
      typeof value.result !== 'string'
    ) {
      console.error(`ci-correctness-gate: invalid needs entry for ${id}`);
      process.exit(1);
    }
    needs[id] = { result: value.result as NeedEntry['result'] };
  }
  return needs;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    console.error(`ci-correctness-gate: ${name} is required`);
    process.exit(1);
  }
  return value;
}

/** The latest execution of every job in this run, a re-run of single jobs included. */
async function fetchJobs(): Promise<JobRun[]> {
  const url = `${requireEnv('GITHUB_API_URL')}/repos/${requireEnv('GITHUB_REPOSITORY')}/actions/runs/${requireEnv('GITHUB_RUN_ID')}/jobs`;
  const headers = { authorization: `Bearer ${requireEnv('GITHUB_TOKEN')}` };
  const jobs: JobRun[] = [];
  for (let page = 1; ; page += 1) {
    const response = await fetch(`${url}?filter=latest&per_page=100&page=${String(page)}`, {
      headers,
    });
    if (!response.ok) {
      console.error(
        `ci-correctness-gate: listing jobs failed with HTTP ${String(response.status)}`,
      );
      process.exit(1);
    }
    const body = (await response.json()) as { total_count: number; jobs: JobRun[] };
    jobs.push(...body.jobs);
    if (body.jobs.length === 0 || jobs.length >= body.total_count) return jobs;
  }
}

const needsRaw = requireEnv('NEEDS_JSON');
const macosCiDisabled = process.env['MACOS_CI_DISABLED'] === 'true';
const sha = process.env['GITHUB_SHA'] ?? 'unknown';

const outcome = evaluateCorrectnessGate(parseNeeds(needsRaw), macosCiDisabled);
const jobs = await fetchJobs();
const evidence = stepEvidence(jobs, macosCiDisabled);
const problems = [
  ...(outcome.ok ? [] : outcome.problems),
  ...evidence
    .filter(({ result }) => result !== 'success')
    .map(({ job, step, result }) => `${job}: ${step}: ${result}`),
];
// On a pull request GITHUB_SHA is the merge commit; the jobs carry the commit that was pushed.
const head = jobs[0]?.head_sha ?? sha;

const summaryPath = process.env['GITHUB_STEP_SUMMARY'];
if (summaryPath !== undefined && summaryPath !== '') {
  const scope = macosCiDisabled
    ? 'Scope: **partial** — `MACOS_CI_DISABLED=true`, so macOS has no result here'
    : 'Scope: full';
  const verdict =
    problems.length === 0
      ? ['All required jobs and test steps **executed** and succeeded.']
      : [
          '**Failed** — required jobs or test steps did not all succeed:',
          '',
          ...problems.map((problem) => `- ${problem}`),
        ];
  const lines = [
    '## Correctness gate',
    '',
    `- tested commit: \`${sha}\` (head \`${head}\`)`,
    `- ${scope}`,
    '',
    ...verdict,
    '',
    '| Job | Test step | Result |',
    '| --- | --- | --- |',
    ...evidence.map(({ job, step, result }) => `| ${job} | ${step} | ${result} |`),
    '',
  ];
  appendFileSync(summaryPath, lines.join('\n'));
}

if (problems.length > 0) {
  console.error('ci-correctness-gate: full correctness requirements not met:');
  for (const problem of problems) {
    console.error(`  ${problem}`);
  }
  process.exit(1);
}

if (macosCiDisabled) {
  console.log(
    '::warning::correctness gate is partial: MACOS_CI_DISABLED=true leaves macOS untested',
  );
}
console.log(
  `ci-correctness-gate: ${macosCiDisabled ? 'partial' : 'full'} ok at ${sha} (head ${head}), ${String(evidence.length)} test steps`,
);
