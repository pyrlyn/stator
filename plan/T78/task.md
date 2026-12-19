---
status: in progress
priority: P0
complexity: 1
readiness: 0%
agent: OpenAI / GPT-6
---

# T78. Require a complete Test262 shard set (#358)

## Steps

1. Exercise the aggregate entry with duplicate shard numbers and disjoint paths.
2. Require one nonempty result per index for the pinned corpus before publishing totals.
3. Separate configured jobs, observed checks and merge requirements in the toolchain docs.

## Check

Run `pnpm run test packages/tests/unit/phase6.test.ts packages/tests/unit/ci-workflow.test.ts`,
`pnpm run ci` and paired `pnpm run bench:record`. Confirm the hosted eight-shard report
at the PR head. Keep #358 open for release policy and execution evidence.
