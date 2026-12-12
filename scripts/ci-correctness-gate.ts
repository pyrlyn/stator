// CI workflow entry: fail when any full-correctness job was skipped, cancelled, or red.
import { appendFileSync } from 'node:fs';
import {
  evaluateCorrectnessGate,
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

const needsRaw = process.env['NEEDS_JSON'];
if (needsRaw === undefined || needsRaw === '') {
  console.error('ci-correctness-gate: NEEDS_JSON is required');
  process.exit(1);
}

const macosCiDisabled = process.env['MACOS_CI_DISABLED'] === 'true';
const sha = process.env['GITHUB_SHA'] ?? 'unknown';

const outcome = evaluateCorrectnessGate(parseNeeds(needsRaw), macosCiDisabled);

const summaryPath = process.env['GITHUB_STEP_SUMMARY'];
if (summaryPath !== undefined && summaryPath !== '') {
  const lines = [
    '## Correctness gate',
    '',
    `- commit: \`${sha}\``,
    `- macos jobs required: ${macosCiDisabled ? 'no (`MACOS_CI_DISABLED=true`)' : 'yes'}`,
    '',
  ];
  if (outcome.ok) {
    lines.push('All required jobs **executed** and succeeded.');
  } else {
    lines.push('**Failed** — required jobs did not all succeed:', '');
    for (const problem of outcome.problems) {
      lines.push(`- ${problem}`);
    }
  }
  lines.push('');
  appendFileSync(summaryPath, lines.join('\n'));
}

if (!outcome.ok) {
  console.error('ci-correctness-gate: full correctness requirements not met:');
  for (const problem of outcome.problems) {
    console.error(`  ${problem}`);
  }
  process.exit(1);
}

console.log(`ci-correctness-gate: ok at ${sha}`);
