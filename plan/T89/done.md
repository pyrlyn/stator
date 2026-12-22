# T89. Align collection constructor verification across compilers

In e2badb6f, the Zig verifier leaves the optional iterable to the `collection_new`
handler. It reports the constructor type first, then visits the iterable once, as
the TypeScript verifier does. The generic child walk had already visited the same
subtree before the handler ran. A nested Map/Set regression produced seven
diagnostics before the fix and now produces STA4053, STA4053, STA4007.

## Check against origin/main at 161535b0

`pnpm run test:zigdiff --filter=map_set` compares four HIR inputs per fixture.
On the mutated subset input Zig produced five diagnostics for four problems.
On the mutated golden input it produced nine for six. Both lists now match the
TypeScript output byte for byte, including source locations and order.

| Check | Before | After |
| --- | --- | --- |
| `pnpm run build`, `pnpm run runtime`, `pnpm run ci` | exit 0 | exit 0 |
| `pnpm run zig-core:test` | 108 passed | 109 passed |
| `pnpm run test:zigdiff --filter=map_set` verifier | 6/8 same | 8/8 same |
| `STATOR_TEST_JOBS=3 pnpm run test:zigdiff` verifier | 5063/5066 same | 5065/5066 same |
| `pnpm run bench:record` | exit 0 | exit 0 |

CI reported 881 passing unit tests, 1033 passing subset fixtures with 27 expected
failures, 581 passing golden fixtures and 23 self-hosting targets matching the
baseline. The two optional Intl fixtures were skipped in the default runtime.
The same-host geometric mean across 22 programs went from 111.47 ms to 112.22 ms (+0.67%). Both the overall and per-program gates passed.

Only the two collection verifier results changed in the full comparison.
The remaining `arguments` case is covered by #464. A separate run on a temporary
copy of 80076ed1 from that PR with this verifier change passed 110 Zig tests and
reported `verifier: 5066/5066 same, 0 different, 0 refused, 0 crashed`.
