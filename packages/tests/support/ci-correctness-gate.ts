// Aggregates GitHub Actions `needs` for the full correctness gate (pyrlyn/stator#358).
// A green `correctness gate` job means every listed job ran and succeeded — not skipped.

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
