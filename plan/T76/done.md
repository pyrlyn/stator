# T76. Concurrent async chains drive a collector count below zero

`compactDirty` in `packages/runtime/src/jsrt_gc.zig` now takes a swept object off the dirty list in
the collection that swept it. The async lowering and the job queue, which the card suspected, were
not at fault.

## Cause

1. `sweepZct` frees an object whose count is 0 and releases the references it holds. When trial
   deletion holds the object as a cycle candidate, the memory has to stay until the next
   collection, so the object is only marked `swept_bit`.
2. `compactDirty` dropped finalized objects (`dead_bit`) from the dirty list and kept swept ones.
   Closure environments, async frames and generators are always dirty, so they are on that list
   at every collection, with a log of the references they held.
3. The next `reconcile` compared that log with what the swept object holds now. Its trace leaves out
   children that died with it, so they looked like removed references and were released again. That
   is the second release that the check in `decChild` stopped.

A temporary trace in `recount` showed it on the card's program with the sanitized runtime: holder
`async frame`, count 0, buffered, swept, two references in the log and none traced, right before the
panic.

No promise is needed. Two closures over one environment that outlive a collection and die together
do it: the first release makes the environment a candidate, the second takes its count to 0.
`closures_shared_env.ts` is that program, and it panicked too.

## What was done

- The fix, `docs/VALUE.md` §4.12, plan-notes 435. The count check is unchanged.
- `test_shared_env` in `packages/runtime/tests/roots.c`: the same case in three collections, with
  no reliance on the allocation threshold.
- Golden fixtures `async_chains.ts` (the card's program) and `closures_shared_env.ts`.
- `packages/tests/bench/programs/promises.ts` runs 600 rounds.

`promises.ts` does three times the work now, so the first `pnpm run bench:record` on a host that has
an older recording reports it as a regression. Remove that host's old results once.

## Check

Linux x64, clang 21.1.8, Zig 0.17.1, Node 26.7.0.

| Command | Before | After |
| --- | --- | --- |
| `pnpm run test:golden --filter=async` | 3 passed, 1 failed (panic) | 4 passed |
| `pnpm run test:golden --filter=bench/promises` | 1 failed (panic) | 1 passed |
| `pnpm run test:golden --filter=closures_shared` | 1 failed (panic) | 1 passed |
| The same three with `STATOR_RUNTIME=asan` | the same three panics | all pass |
| `runtime-test`, `runtime-test-asan` (`roots.c`) | panic in both | `roots ok` in both |

`pnpm run test:asan`: `golden: 605 fixtures — 605 passed, 0 failed`. The card's program also passes
with `JSRT_GC_VERIFY=1`, in both flavors.

The other steps of `pnpm run ci`, run one by one, exit 0: unit `904 passed`, subset `1081 passed`,
golden `605 passed`, self-hosting, builtins, Node coverage, leak, lint, dupes and typecheck. Its
first step, `scripts/check-node.ts`, fails on `main` as well: `mise.toml` pins Node 26.15.1 and
`.node-version` 26.7.0.

`pnpm run bench:record` on `main` and then with the fix (`promises.ts` at 200 rounds in both, same
host) passes the gate for all 22 programs. The host was shared and noisy, so the times say only that
nothing got much slower: geomean 168.1 ms before, 145.7 ms after.
