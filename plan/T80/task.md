---
status: in progress
priority: P1
complexity: 2
readiness: 0%
agent: OpenAI / GPT-6
---

# T80. Compare AOT process times on shared programs (#364)

## Steps

1. Reproduce the asymmetric denominator with an unavailable benchmark and Stator-only cases.
2. Pair output-verified programs by key. Retain all Stator measurements for the regression gate.
3. Record both means and the keys for each reference in JSON and show omissions in the report.

## Check

Run `pnpm run test packages/tests/unit/bench-gate.test.ts`, `pnpm run ci` and
`pnpm run bench:record` on base and head on one idle host. Inspect the JSON and Markdown.
