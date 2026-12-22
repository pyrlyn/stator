---
status: in progress
priority: P1
complexity: 2
readiness: 0%
agent: OpenAI / GPT-6
---

# T85. Release unpublished bytecode after compilation fails (#365)

## Steps

1. Reproduce a late rejection after nested functions finish.
2. Reclaim the unpublished allocations without touching live closures or interned names.
3. Exercise repeated failures and a retained function in one process.

## Check

Run engine Zig tests, GC stress, leak and sanitizer checks, and `pnpm run engine:bench`. Run `pnpm run ci` and paired `pnpm run bench:record` before closing.
