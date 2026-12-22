---
status: in progress
priority: P1
complexity: 2
readiness: 0%
agent: OpenAI / GPT-6
---

# T83. Resolve a Promise without an argument (#387)

## Steps

1. Reproduce STA1214 and add both subset decisions.
2. Represent the omitted value as undefined in the existing HIR.
3. Compare settlement order and thrown handler rejection with Node.

## Check

Run targeted subset, golden and Zig comparison checks. Run `pnpm run ci` and paired `pnpm run bench:record` before closing.
