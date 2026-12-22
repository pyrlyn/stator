---
status: in progress
priority: P2
complexity: 1
readiness: 0%
agent: OpenAI / GPT-6
---

# T89. Align collection constructor verification across compilers

## Steps

1. Compare the diagnostic lists on the same malformed HIR for both Map/Set fixtures.
2. Trace ownership of the optional iterable walk and test its order and multiplicity.
3. Fix the responsible verifier, document the invariant and compare the full corpus.

## Check

Run `pnpm run build`, `pnpm run ci`, `pnpm run zig-core:test`, `pnpm run test:zigdiff`
and `pnpm run bench:record` against a same-host origin/main recording.
Both `map_set` fixtures must match the TypeScript verifier on all four HIR variants.
No other comparison may regress.
