---
status: in progress
priority: P1
complexity: 3
readiness: 0%
agent: OpenAI / GPT-6
---

# T79. Investigate intermittent Zig optimizer parity failures

## Steps

1. Compare the failed and successful CI runs on the same revision. Establish the clean baseline.
2. Trace the optimized HIR through the Zig writer, child process and comparison in zigdiff.
   Separate differing bytes from changes in the way the runner reads them.
3. Reproduce the mismatch, add a focused regression and fix the responsible layer.
   Preserve the oracle, exact comparison and ratchet.
4. Repeat the failing case and run the full checks on the fix.

## Check

Run `pnpm run build`, `pnpm run ci`, `pnpm run zig-core:test`, `pnpm run test:zigdiff`
and `pnpm run bench:record` against the origin/main result on the same host.
The passes stage must have zero differences and zero crashes.
