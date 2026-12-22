---
status: in progress
priority: P1
complexity: 4
readiness: 0%
agent: OpenAI / GPT-6
---

# T90. Investigate the twelve lowering differences

## Steps

1. Compare the HIR and source of each remaining difference after T80. Count refusals separately.
2. Reproduce observable failures against Node and test HIR invariants on both frontends.
3. Fix confirmed causes with focused regressions. Keep unsupported inference separate.
4. Compare the full corpus and benchmark against origin/main without changing thresholds.

## Check

Run `pnpm run build`, `pnpm run ci`, `pnpm run zig-core:test`, `pnpm run test:zigdiff`
and the same-host `pnpm run bench:record` gate. Account for every targeted fixture.
No new regressions may appear.
