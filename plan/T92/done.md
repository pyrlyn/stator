# T92. Unify the lowering reference for JavaScript constructors and equivalent types

## Why TypeScript 6.0.3

[The T41 contract](https://github.com/pyrlyn/stator/blob/161535b078eeede0c0131baabf9950c56e34fb19/plan/T41/task.md#L9-L26) fixes the shipped TypeScript compiler as the reference for every stage of the Zig port. It uses the in-process `typescript@6.0.3` checker. Using TypeScript 7 as the source of lowering types would change that contract and discard the difference between an inferred JS instance and an implicit `any`.

This PR uses one internal project setting for Stator's TypeScript 6 inference, including the existing JS variable flow behavior. Standalone transpiler checks continue to target TypeScript 7.0.2. No package, lockfile, expected failure, comparison or threshold changed.

## Findings

| Finding | Severity | Location, reproduction and cause | Fix |
| --- | --- | --- | --- |
| BUG-001 | High | `packages/transpiler/src/binder.zig:1674` and `decls.zig:3379`. A JS function assigning to `this.x` or `F.prototype.x` had no construct signature. Even `new Ctor(1)` with `const Ctor = Point` inferred `any`. | [Bind instance members and reuse the call parameters for construction](https://github.com/pyrlyn/stator/commit/c37b1fc691296b33dee942dce1401f78923056ca). The JS instance stays dynamic. `packages/compiler-zig/src/lower/boundary.zig:86` keeps replaceable methods dynamic through binding, aliases and addition. |
| BUG-002 | Medium | `packages/transpiler/src/expr.zig:2408`. With equivalent interfaces, `[shape, circle]` inferred `Shape[]` even after resolving `Circle` first. | [Use the earlier type ID when both types can absorb each other](https://github.com/pyrlyn/stator/commit/7f8c87b996c84da5ce9701393872f909e3e3adec). The test reverses the array as well. |

Both findings have high confidence. The new session tests failed before the fixes with `any` instead of `Point` and `Shape[]` instead of `Circle[]`. The tests also check that an ordinary call still returns `void` and an empty JS function instantiates as `any`.

## Four lowering inputs

| Input | TypeScript 6.0.3 | TypeScript 7.0.2 | Zig with the Stator configuration |
| --- | --- | --- | --- |
| `subset_function_construct_js.js` | `p: P` | `any` | `P` |
| `function_constructors.js` | `p: P`, `q: P` | Both `any` | Both `P` |
| `bind_receiver.js` | `store: Store`, callable `add` | Both `any` | `Store`, callable `add` |
| `error_construct.js` | `kinds: TypeError[]` | `Error[]` | `TypeError[]` |

The comparison used declaration emit on temporary copies with named exports, the ES2025 target, forced modules, `allowJs`, `checkJs` and strict checking with `noImplicitAny` and `noImplicitThis` off. In the last input, `new TypeError('bad input')` resolves the first element type before the array is checked. The fix does not depend on built-in error names.

## Integration

The branch builds on `t91-inference` (#467) to extend its existing dynamic-result handling. It does not include the TypeScript lowering fixes from #466. The checks cover the full series with #463, #464, #465, #466 and #467 applied to a temporary source tree. The same four files are used throughout.

On the PR branch, the original two differences in `error_construct.js` and `subset_function_construct_js.js` disappear. In `bind_receiver.js` and `function_constructors.js`, the remaining HIR differences are the dynamic results of replaceable methods on the Zig side. #466 applies that safety rule on the TypeScript side. With the preceding PRs included, all four HIR dumps match exactly. No new differing input appeared.

| Lowering over 1,267 inputs | Identical | Different | Refused | Crashes |
| --- | ---: | ---: | ---: | ---: |
| Clean `origin/main` at `161535b0` | 1,241 | 14 | 12 | 0 |
| PR base #467 at `b8038eec` | 1,243 | 12 | 12 | 0 |
| This branch | 1,245 | 10 | 12 | 0 |
| Previous PRs together before T92 | 1,251 | 4 | 12 | 0 |
| Previous PRs together with T92 | 1,255 | 0 | 12 | 0 |

The combined run covered 1,626 fixtures. The verifier matched 5,066/5,066, passes 1,267/1,267 and codegen 1,266/1,266. The gate still has 34 differences. Both compilers matched Node 26.7.0 byte for byte on all four programs on this branch and in the combined run. Two additional probes covered mutation through a second reference and an anonymous constructor assigned to a variable.

## Checks

| Command | Clean main | This branch |
| --- | --- | --- |
| `pnpm run build`, `pnpm run runtime`, `pnpm run ci` | exit 0 | exit 0 |
| Unit, subset and self-hosting | 881 passed, 1,033 passed with 27 expected failures, 23 targets matched | unchanged |
| Golden and ASan golden | 581 passed in each, two optional Intl skips | unchanged |
| `pnpm run zig-core:test` and Zig compiler build | exit 0 | exit 0, 108 compiler tests passed |
| Transpiler `zig build test` | 73 passed | 75 passed |
| `bash tests/differential.sh` | 2,130 of 2,133 matched, zero extra | 2,143 of 2,146 matched, zero extra |
| `pnpm run bench:record` on 22 programs | 113.12 ms geometric mean | 109.00 ms, passed |

The benchmark exercises the TypeScript compiler. It provides a regression check for the project.

### Existing failures

- `node tests/ts7/run.mjs --jobs 4` exits 1 on both revisions. The two existing losses against the stored list are `compiler/jsFunctionWithPrototypeNoErrorTruncationNoCrash` and `conformance/jsdocTemplateTag5`. Comparing all 13,737 outcomes by ID found no new losses. Passes rose from 10,208 on main to 10,209 on #467 and 10,210 here. The additional passing case is `compiler/targetTypeTest1`, where a function implementing an ambient class has a writable prototype.
- `pnpm run test:typediff` exits 1 on both revisions. The JSON reports are byte-identical, including seven differences and three degradations among 40,517 expressions.
- `zig fmt` would change five of the nine touched Zig files on both revisions. Comparing the formatter edits with #467 found no new changes.

## Reproduce

From the repository root with the pinned toolchain and dependencies:

```sh
pnpm run build
pnpm run runtime
pnpm run bench:record
pnpm run ci
pnpm run zig-core:test
zig build --build-file packages/compiler-zig/build.zig
STATOR_TEST_JOBS=3 pnpm run test:zigdiff
cd packages/transpiler
zig build
zig build test
export STATOR_TRANSPILER="$PWD/zig-out/bin/stator-transpiler"
bash tests/differential.sh
node tests/ts7/run.mjs --jobs 4
```

Use the pinned tsc 7 and library directory for the differential run, and the pinned upstream corpus for the last command. Run the benchmark first on a clean `origin/main` on the same host.
