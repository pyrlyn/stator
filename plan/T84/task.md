---
status: in progress
priority: P1
complexity: 2
readiness: 0%
agent: OpenAI / GPT-6
---

# T84. Distinguish native entries from interpreter fallback (#363)

## Steps

1. Force the script to interpret so the only possible native entries are into the selected callee.
2. Check a handled callee as a negative control.
3. Compare the same answers in Node and both engine modes.

## Check

Run engine Zig tests and check both probes under GC stress. Run `pnpm run engine:bench`. Run `pnpm run ci` and paired `pnpm run bench:record` before closing.
