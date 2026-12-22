---
status: in progress
priority: P1
complexity: 3
readiness: 0%
agent: OpenAI / GPT-6
---

# T80. Resolve arguments parity between the two compilers

## Steps

1. Trace the arguments fixtures from TypeScript signatures through HIR and both verifiers.
2. Check actual calls against pinned Node, including inlining, receivers and invalid indices.
3. Add regressions for each confirmed issue and fix the responsible compiler or shared layer.
4. Compare the original and fixed results without changing the parity baseline.

## Check

Run `pnpm run build`, `pnpm run ci`, `pnpm run zig-core:test`, `pnpm run test:zigdiff`
and `pnpm run bench:record` against a same-host origin/main recording.
The arguments fixtures must agree at every measured stage. Both binaries must
match Node on the arguments golden.
