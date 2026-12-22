# T93. Resolve the twelve Zig lowering refusals

## Findings

On clean main at `161535b0`, the lowering comparison reported 12 refusals. Ten involved the same two missing steps in package preparation. One was the Promise case covered by [#460](https://github.com/pyrlyn/stator/pull/460). One was a harness error. The new adapter test also exposed an incorrect diagnostic. All findings have high confidence.

| ID | Severity | Reproduction and cause | Change |
| --- | --- | --- | --- |
| BUG-001 | High | `packages/transpiler/src/project.zig:846`. An import of an overlay-only module missed the resolver's on-disk directory listing. The importer was the sole file in the two-file reproduction. | [Search the overlay in extension order](https://github.com/pyrlyn/stator/commit/766766445fbf831144aa588b3f4388e8d54fdb0e). The regression covers disk and virtual imports in one program. |
| BUG-002 | High | `packages/compiler-zig/src/cli/driver.zig:159`. Run `statorc-zig lower --mode=js packages/tests/golden/js/pkg_imports/main.js`. The driver ignored the adapter, so package and CommonJS graphs stopped before lowering with STA1214, STA1110 or STA0012. | [Load rewritten sources and map vendor positions](https://github.com/pyrlyn/stator/commit/fc5c0648d3a315902b87b37f1a8718093ed30e36) in build, explain and lower. Keep explicit `none` and unbundled program inspection. |
| BUG-003 | Medium | `packages/compiler-zig/src/frontend/gate_call.zig:608`. A custom adapter emitting `new Proxy({}, {})` reached the generic STA1214 constructor diagnostic. | [Report STA1203 for the JS global](https://github.com/pyrlyn/stator/commit/9a0db12457cb5ac13435ecbb17eed98a48883434) and test the original source position and a local constructor of the same name. |
| BUG-004 | Medium | `packages/tests/zigdiff/run.ts:31,231`. The presence of `lowered.json` sent hand-built HIR to `lower` with an empty path, causing STA0007. | [Represent the source-free input explicitly](https://github.com/pyrlyn/stator/commit/9fea925afd226372a4be07609a61f58ef5e99cee). The verifier still checks both dumps and the pass comparison still runs. |

## Scope and dependencies

This branch targets `codex/399-zig-promise-constructor` at `72e4afcc`. #460 is still a draft. Review this change against that branch to keep the Promise fix separate. [T87's existing change](https://github.com/pyrlyn/stator/commit/d416a4ef) already fixes the original `Promise.prototype.constructor` refusal. The added T87 fixtures account for four more lowered programs, and the fold probe accounts for one fewer source input.

The adapter reuses the current Node and TypeScript vendor planner for package bindings and Node location rewrites. It sends Zig the virtual files, adapter inputs and source map segments. Stator Transpiler checks the resulting graph. The Zig gate, lowering, verifier, passes and code generator run independently. T41 still needs to replace the planner before removing the TypeScript package. No dependency, lockfile, ratchet threshold or HIR comparison changed.

The ten package cases are `node_cjs_entry`, `node_pkg_location`, `node_realworld_minimist`, `pkg_cjs_cycle`, `pkg_cjs_nested_require`, `pkg_class`, `pkg_export_star`, `pkg_import_json`, `pkg_imports` and `pkg_shared_dependency`. The Zig binaries for all ten and the original Promise program matched pinned Node stdout byte for byte.

## Differential results

| Stage | Clean main | This branch | Earlier fixes plus this branch |
| --- | ---: | ---: | ---: |
| Gate | 1,591/1,625 | 1,610/1,632 | 1,610/1,632 |
| Lower | 1,241/1,267 | 1,256/1,270 | 1,270/1,270 |
| Lower refusals | 12 | 0 | 0 |
| Verifier | 5,063/5,066 | 5,079/5,082 | 5,082/5,082 |
| Passes | 1,267/1,267 | 1,271/1,271 | 1,271/1,271 |
| Codegen | 1,266/1,266 | 1,270/1,270 | 1,270/1,270 |

The 14 remaining HIR differences and three verifier differences on this branch match main by fixture and detail. The last column is a temporary integration check with #463 through #468. No fixture crashed and the oracle threw on zero inputs. The 22 remaining gate differences are outside this task.

## Checks

| Check | Main | This branch |
| --- | --- | --- |
| `pnpm run build`, `pnpm run runtime`, `pnpm run ci` | Passed | Passed |
| Unit tests | 881 passed | 885 passed |
| Subset | 1,033 passed, 27 expected failures | 1,039 passed, 27 expected failures |
| Golden, repeated under ASan/UBSan | 581 passed per run | 582 passed per run |
| Selfhost | 23 targets | 23 targets |
| `pnpm run zig-core:test`, `pnpm run test:zigdiff` | Passed | Passed |
| Transpiler `zig build test` and `tests/differential.sh` against tsc 7.0.2 and its own libraries | Passed, 0 false positives and 3 misses | Same |
| `pnpm run bench:record`, 22 programs | 107.07 ms | 109.53 ms (+2.3%), passed |

Two optional Intl programs were skipped by both default builds. The first benchmark comparison exceeded the 20% geomean threshold by reporting +27.6%. I compared the emitted C for each of the 22 programs with main using the same source paths. All were byte-identical. I repeated the benchmark after the other local suites finished against the original recording with the same thresholds.

The Zig formatter proposes the same pre-existing edits in `packages/transpiler/src/project.zig` on both revisions. The other touched Zig files pass `zig fmt --check`.

Additional checks outside the required CI gate still fail on both revisions.

- The standalone TypeScript 7 upstream suite loses `compiler/jsFunctionWithPrototypeNoErrorTruncationNoCrash` and `conformance/jsdocTemplateTag5` against its stored list. The 13,737 outcomes agree across revisions with timings excluded.
- Running `pnpm run test:typediff` on the same corpus with both transpiler binaries produces byte-identical reports. There are seven type differences in 40,537 expressions, three degraded results and pre-existing API differences.

## Reproduction

Use the pinned tools and both frozen lockfiles. Run the benchmark first on clean main and retain the same-host recording for the branch comparison.

```sh
pnpm run build
pnpm run runtime
pnpm run bench:record
pnpm run ci
pnpm run zig-core:test
zig build --build-file packages/compiler-zig/build.zig -j3
node packages/tests/zigdiff/cli.ts bundle
pnpm run test:zigdiff --filter=synthetic/folds
STATOR_TEST_JOBS=3 pnpm run test:zigdiff
```

The new command-line group has 9/9 identical results. The isolated fold probe has zero gate and lower cases, 2/2 verifier checks and 1/1 pass comparison.
