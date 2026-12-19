---
status: in progress
priority: P1
complexity: 2
readiness: 0%
agent: OpenAI / GPT-6
---

# T86. Consume synchronous iterables in Promise.all (#387)

## Steps

1. Record Node output and reproduce STA1214 on the public build path in both modes.
2. Use the iterator protocol, subscribe as each value arrives and reject on an abrupt step.
3. Compare both frontends, execute the golden fixtures and check the native runtime under GC stress.

## Check

Run the promise subset, golden, native unit and zigdiff tests, plus ASan and leak checks. Run `pnpm run ci` and paired `pnpm run bench:record` before closing.
