# T90. Investigate the twelve lowering differences

This change fixes three confirmed bugs across eight fixtures. Five of the
twelve targeted differences disappear. Three more inputs now exercise fixed
runtime failures while retaining differences in type metadata.

All nine original JavaScript goldens produced Node's output with both compilers.
Replacing methods at runtime exposed two bugs in the TypeScript compiler. The
two thread inputs exposed invalid source locations in both compilers.

| Finding | Severity | Cause and regression | Fix |
| --- | --- | --- | --- |
| BUG-001 | Critical | `packages/compiler/src/lower/index.ts:1320` trusted the original return type after replacing a prototype method or descriptor callback. Reading `.length` on the new numeric result aborted the native program in `as_string`. Zig and Node returned `undefined`. | [950f6a79](https://github.com/pyrlyn/stator/commit/950f6a7969f9e44fd6a43065f894ddc5d895dc89) keeps these JS results dynamic through bound calls, aliases and addition. |
| BUG-002 | High | `packages/compiler/src/frontend/program.ts:746` allowed the checker to treat a local JS `require('path')` as a namespace import. The TypeScript build printed `b.txt` after replacing `path.basename`. Zig and Node printed `replaced`. | [bd0d2eea](https://github.com/pyrlyn/stator/commit/bd0d2eea64f7a92f3eb761748caf0f779b89d9dc) preserves runtime access to the returned object and keeps static imports resolved. |
| BUG-003 | Medium | `packages/compiler/src/lower/index.ts:10246,12022` and `packages/compiler-zig/src/lower/program.zig:187–196` computed imported generic body locations in the caller. The source map test could not find the correct `#line` for `return new Thread<T>(work)`. | [ca09fa49](https://github.com/pyrlyn/stator/commit/ca09fa49695f9c91d70864ca5316a515544963b9) uses the declaring file for specialized functions and classes. |

All three fixes have high confidence. The regressions fail before the respective fix and pass afterward.

## Accounting for the twelve inputs

| Fixtures | Result |
| --- | --- |
| `node_module.js`, `node_timers.js`, `node_crypto.js` | Identical HIR after BUG-002. |
| `subset_std_thread_js.js`, `subset_std_thread_ts.ts` | Identical HIR after BUG-003. Both the function and the class map to the correct lines in `std/src/thread.ts`. |
| `function_constructors.js`, `bind_receiver.js`, `object_reflection.js` | BUG-001 fixed. Both compilers now match Node on the mutations. The remaining differences concern the provenance of Unknown values, including nested fields. |
| `subset_function_construct_js.js` | TypeScript recognizes the JS constructor instance and widens it to Unknown. Zig's checker infers `any`. The HIR records different `fromImplicitAny` flags. |
| `error_construct.js` | The checkers choose different structurally compatible array element types, TypeError and Error. Class names, messages and runtime `instanceof` results agree. |
| `overload_fallback.js` | TypeScript sees the JSDoc overloads. Stator Transpiler models the implementation signature only. Matching calls, fallback calls and the thrown error agree. |
| `self_reference_initializer.js` | TypeScript infers `any` for the recursive bindings. Zig infers functions returning boolean. The recursive calls agree with Node. |

Seven HIR differences remain. Resolving them requires decisions on JS inference
and type provenance. No comparison, refusal or failure threshold was relaxed.

## Check against origin/main at 161535b0

The baseline contains two `arguments` differences tracked in #464. This branch
is independent of that PR. Refusals are a separate counter.

| Command or stage | Before | After |
| --- | --- | --- |
| `pnpm run build`, `pnpm run runtime`, `pnpm run ci` | exit 0 | exit 0 |
| Unit tests | 881 passed | 882 passed |
| Subset | 1,033 passed, 27 expected failures | unchanged |
| Golden and ASan golden | 581 passed in each, 2 optional Intl skips | unchanged |
| Self-hosting | 23 targets matched | unchanged |
| `pnpm run zig-core:test`, `zig fmt --check` on changed files | Zig tests passed | both passed |
| `STATOR_TEST_JOBS=3 pnpm run test:zigdiff` lowering | 1,241/1,267 same, 14 different, 12 refused | 1,246/1,267 same, 9 different, 12 refused |
| `pnpm run bench:record` | 124.26 ms | 105.50 ms |

Both benchmark gates passed across 22 programs on the same host. The times are
geometric means. The full comparison covered 1,626 fixtures with zero crashes
and zero oracle exceptions. Gate, verifier, passes and codegen were unchanged.

A separate temporary copy with the code from #463, #464 and #465 applied to
this branch reported `lower: 1248/1267 same, 7 different, 12 refused, 0 crashed`
and `verifier: 5066/5066 same, 0 different, 0 refused, 0 crashed`.
