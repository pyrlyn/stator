---
status: in progress
priority: P1
complexity: 3
readiness: 0%
agent: OpenAI / GPT-6
---

# T88. JavaScript tagged template calls (#391)

## Steps

1. Reproduce STA1214 with both CLIs and pin the JS and strict TS verdicts.
2. Lower each template site once. Use the shared call and array paths for the
   receiver, uncoerced substitutions and frozen cooked and raw strings.
3. Compare identity, escaping, evaluation order, throws and native output with
   pinned Node, then compare all Zig stages with the reference frontend.

4. Extend calls to computed keys and super. Check key evaluation, lookup before holes,
   the original receiver, inherited overrides and failures against both native drivers.
5. Route String.raw through the String constructor and check the raw data descriptor, coercions and abrupt completions through both CLIs.
6. Check zero-argument String.raw and own-key queries on JS Unknown receivers, including exceptions, prototype misses and strict TS refusals.

## Check

Run the tagged subset and golden fixtures, runtime and Zig tests, zigdiff,
ASan and GC stress, pnpm run ci and paired pnpm run bench:record.
