// Aggregates GitHub Actions `needs` for the full correctness gate (pyrlyn/stator#358).
// A green `correctness gate` job means every listed job ran and succeeded — not skipped — and so did
// each of its test steps: a job whose test steps were all skipped is green too.

export const MACOS_CORRECTNESS_JOB_IDS = [
  'runtime-macos',
  'asan-macos',
  'intl-macos',
  'ffi-macos',
] as const;

/** Jobs that must succeed on every pull request and push (matrix legs included). */
export const REQUIRED_CORRECTNESS_JOB_IDS = [
  'test262',
  'test262-report',
  'static',
  'frontend-coverage',
  'frontend',
  'frontend-desktop',
  'runtime',
  'asan',
  'intl',
  'ffi',
  'zig',
  ...MACOS_CORRECTNESS_JOB_IDS,
] as const;

export type NeedsResult = 'success' | 'failure' | 'cancelled' | 'skipped';

export interface NeedEntry {
  result: NeedsResult;
}

export function evaluateCorrectnessGate(
  needs: Record<string, NeedEntry>,
  macosCiDisabled: boolean,
): { ok: true } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const macosOptional = macosCiDisabled
    ? new Set<string>(MACOS_CORRECTNESS_JOB_IDS)
    : new Set<string>();

  for (const id of REQUIRED_CORRECTNESS_JOB_IDS) {
    if (macosOptional.has(id)) continue;
    const entry = needs[id];
    if (entry === undefined) {
      problems.push(`${id}: missing from needs`);
      continue;
    }
    const { result } = entry;
    if (result === 'success') continue;
    problems.push(`${id}: ${result}`);
  }

  if (problems.length > 0) return { ok: false, problems };
  return { ok: true };
}

/** One job of a run, as `GET /repos/{repo}/actions/runs/{id}/jobs` returns it. */
export interface JobRun {
  readonly name: string;
  readonly conclusion: string | null;
  readonly head_sha?: string;
  readonly steps?: readonly { readonly name: string; readonly conclusion: string | null }[];
}

export interface RequiredSteps {
  /** The name GitHub shows for the job, matrix leg included. */
  readonly job: string;
  /** Set on a leg that `MACOS_CI_DISABLED` drops. */
  readonly macos?: true;
  /** Step names as the API reports them: `Run <command>` for a step without a `name`. */
  readonly steps: readonly string[];
}

const RUNTIME_STEPS = [
  'test:runtime',
  'test:golden',
  'test:selfhost',
  'test:builtins',
  'test:leak',
];

function runs(...scripts: readonly string[]): string[] {
  return scripts.map((script) => `Run pnpm run ${script}`);
}

function unixLegs(job: string, steps: readonly string[]): RequiredSteps[] {
  return [
    { job: `${job} (linux/x64)`, steps },
    { job: `${job} (linux/arm64)`, steps },
    { job: `${job} (macos/arm64)`, macos: true, steps },
  ];
}

const FRONTEND_STEPS = [...runs('test:subset'), 'Unit tests'];

/** The steps that are the evidence. Set-up steps are left out: some are skipped by platform. */
export const REQUIRED_CORRECTNESS_STEPS: readonly RequiredSteps[] = [
  { job: 'static analysis', steps: runs('typecheck', 'lint', 'dupes', 'test:node-coverage') },
  { job: 'frontend (linux/x64)', steps: [...runs('test:subset'), 'Unit tests with coverage'] },
  { job: 'frontend (linux/arm64)', steps: FRONTEND_STEPS },
  { job: 'frontend (macos/arm64)', macos: true, steps: FRONTEND_STEPS },
  { job: 'frontend (windows/x64)', steps: FRONTEND_STEPS },
  { job: 'frontend (windows/arm64)', steps: FRONTEND_STEPS },
  ...unixLegs('runtime', runs(...RUNTIME_STEPS)),
  ...unixLegs('asan', runs('test:asan')),
  ...unixLegs('intl', runs('test:intl')),
  ...unixLegs('ffi', runs('test:ffi')),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((shard) => ({
    job: `test262 conformance (shard ${String(shard)}/8)`,
    steps: ['Run Test262'],
  })),
  { job: 'test262 conformance', steps: ['Aggregate and gate'] },
  {
    job: 'zig suites',
    steps: [...runs('zig-core:test', 'interp:test', 'test:zigdiff'), 'Stator Transpiler suites'],
  },
];

export interface StepEvidence {
  readonly job: string;
  readonly step: string;
  /** What the API reported; `missing` when the run has no such job or step. */
  readonly result: string;
}

/** What each required step did in this run, in the order of `REQUIRED_CORRECTNESS_STEPS`. */
export function stepEvidence(jobs: readonly JobRun[], macosCiDisabled: boolean): StepEvidence[] {
  return REQUIRED_CORRECTNESS_STEPS.filter(
    (required) => !(macosCiDisabled && required.macos === true),
  ).flatMap(({ job, steps }) => {
    // dependabot.yml calls ci.yml as a job of its own, which puts `ci / ` before every name.
    const found = jobs.find(({ name }) => name === job || name.endsWith(` / ${job}`));
    return steps.map((step) => ({
      job,
      step,
      result:
        found?.steps?.find(({ name }) => name === step)?.conclusion ??
        (found === undefined ? 'missing job' : 'missing step'),
    }));
  });
}
