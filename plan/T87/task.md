---
status: in progress
priority: P1
complexity: 1
readiness: 0%
agent: OpenAI / GPT-6
---

# T87. Zig parity for Promise.prototype.constructor reads (#399)

## Steps

1. Replay the #412 JS golden with both compilers on 161535b0.
2. Share the ambient constructor classification between the Zig gate and lowering.
3. Check constructor identity, shadowing and unsupported positions on both public CLIs.
4. Exercise plain JS instance reads through the dynamic property path, including receiver effects and strict-mode refusals.

## Check

Run the Promise subset, golden and zigdiff slices, then run both compiled artifacts
against pinned Node. Run the Zig compiler suite, pnpm run ci and paired pnpm run
bench:record before closing. This slice leaves the T41 migration with its owner.
