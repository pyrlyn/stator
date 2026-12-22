# T91. Check the seven remaining lowering differences against both TypeScript versions

Three Zig inference defects account for three of the seven lowering differences left after #466. The other four reproduce in the two pinned versions of TypeScript. This branch starts at `161535b0` on `main` and does not include changes from #463, #464, #465 or #466.

| Finding | Severity | Location and reproduction | Change |
| --- | --- | --- | --- |
| BUG-001 | High | `packages/transpiler/src/relate.zig:1242`, `expr.zig:2355`. Choosing a recursive arrow with `?:` or `||` hid the cycle and inferred a boolean result. See `js-recursive-choice`. | [Keep the resolution frame during inference and request literal context only for literals](https://github.com/pyrlyn/stator/commit/9d019e341f6fe3a817cd17c9f1328ea4c1b43aaf) |
| BUG-002 | High | `packages/transpiler/src/jsdoc.zig:171`, `decls.zig:2723`. Calling an overloaded identity function used its implementation signature. Valid number and string calls failed while boolean calls passed. See `js-overload-signatures`. | [Bind the public JSDoc signatures in source order and use the implementation to check the body](https://github.com/pyrlyn/stator/commit/1f06f59200a4538a21e09274fb0de1bc04155c6c) |
| BUG-003 | High | `packages/transpiler/src/binder.zig:1686`, `decls.zig:2141`, `packages/compiler-zig/src/lower/boundary.zig:86`. A property added by `Object.defineProperty` lost its getter type. Recovering the type alone caused a native abort when the reflected getter was replaced. See `js-defined-properties`. | [Infer literal descriptors and keep reflected callback results dynamic through aliases and addition](https://github.com/pyrlyn/stator/commit/2d837a2c64fdedf7da0c55cbf6c9cc4cfb62f408) |

All three findings have high confidence. On the three new fixtures, the original checker issued eight spurious diagnostics and missed eight. The corrected checker matches all 13 TypeScript 7.0.2 diagnostics, including their columns.

## Accounting for the seven inputs

| Input | TypeScript 6.0.3 | TypeScript 7.0.2 | Outcome |
| --- | --- | --- | --- |
| `self_reference_initializer.js` | `even` and `odd` are `any` | Same | BUG-001 restores parity. |
| `overload_fallback.js` | Two public signatures for each function | Same | BUG-002 restores parity. |
| `object_reflection.js` | `tagged.tag` is a read-only string | Same | BUG-003 fixes inference. The separate TypeScript lowering fix in #466 is needed for matching HIR on a replaceable getter. |
| `function_constructors.js` | `p` and `q` have type `P` | Both `any` | Different provenance for dynamic values. |
| `subset_function_construct_js.js` | `p: P` | `p: any` | Same constructor difference. |
| `bind_receiver.js` | `store: Store`, callable `add` | Both `any` | Same constructor difference. |
| `error_construct.js` | `kinds: TypeError[]` | `kinds: Error[]` | Different names for structurally compatible elements. |

The last four need a decision on the reference version. The compiler package uses TypeScript 6.0.3 and the transpiler targets 7.0.2. The comparison used declaration emit on temporary copies with named exports, `--moduleDetection force`, `--allowJs --checkJs --strict --noImplicitAny false --noImplicitThis false` and the project's ES2025 target. No dependency, comparison, threshold or expected-failure list changed.

## Verification against origin/main at 161535b0

| Check | Before | After |
| --- | --- | --- |
| `pnpm run build`, `pnpm run runtime`, `pnpm run ci` | exit 0 | exit 0 |
| Unit, subset, self-hosting | 881 passed, 1,033 passed with 27 expected failures, 23 targets matched | unchanged |
| Golden and ASan golden | 581 passed in each, two optional Intl skips | unchanged |
| `pnpm run zig-core:test`, Zig compiler build | exit 0 | exit 0 |
| `zig build test` in the transpiler | 73/73 | 73/73 |
| `bash tests/differential.sh` against tsc 7.0.2 | 2,130 of 2,133 matched, zero extra | 2,143 of 2,146 matched, zero extra |
| `pnpm run test:zigdiff` lowering | 1,241/1,267 same, 14 different, 12 refused | 1,243/1,267 same, 12 different, 12 refused |
| With #463, #464, #465 and #466 applied in a temporary copy | 1,248/1,267 same, 7 different, 12 refused | 1,251/1,267 same, 4 different, 12 refused |
| `pnpm run bench:record`, 22 programs, same host | 130.32 ms geometric mean | 114.53 ms geometric mean |

Both compilers matched pinned Node 26.7.0 byte for byte on all seven inputs in both trees. All 1,626 zigdiff fixtures ran with zero crashes and zero oracle exceptions. Gate, verifier, passes and codegen counts were unchanged on the independent branch.

The benchmark table shows consecutive clean exports of `origin/main` and the patched tree with the same pinned toolchain and runtime. Three earlier attempts against the initial 126.43 ms baseline exceeded thresholds on different programs (`regexp.ts`, `json-roundtrip.ts` and `nbody.ts`). The last measurement also passed the repository's `regressionGate` against that original baseline. This is a regression check only. The benchmark builds through the unchanged TypeScript compiler.

### Existing failures

- `node tests/ts7/run.mjs --jobs 4` still exits 1. The same two entries in the saved passing list fail on both revisions, `compiler/jsFunctionWithPrototypeNoErrorTruncationNoCrash` and `conformance/jsdocTemplateTag5`. Comparing all 13,737 results by ID found zero losses and one gain, `compiler/jsExpandoObjectDefineProperty`. Passes rose from 10,208 to 10,209.
- The optional `pnpm run test:typediff` check for TypeScript inputs exits 1 with identical counts and threshold failures on both revisions. It reports 40,510 of 40,517 expressions equal, seven differences and three degradations.
- `zig fmt --check` flags the same existing edits in `ast.zig`, `decls.zig`, `expr.zig` and `relate.zig`. Comparing formatter output against each revision found no new edits. The seven other changed Zig files pass.

## Reproduce

From `packages/transpiler` with the pinned TypeScript 7 compiler and its libraries configured:

```sh
zig build
zig build test
export STATOR_TRANSPILER="$PWD/zig-out/bin/stator-transpiler"
for name in js-recursive-choice js-overload-signatures js-defined-properties
do
  bash tests/differential.sh -v "tests/fixtures/$name"
done
bash tests/differential.sh
node tests/ts7/run.mjs --jobs 4
```

From the repository root with the runtime built:

```sh
pnpm run zig-core:test
zig build --build-file packages/compiler-zig/build.zig
STATOR_TEST_JOBS=3 pnpm run test:zigdiff
file=packages/transpiler/tests/fixtures/js-defined-properties/replace.js
out=$(mktemp -d)
node "$file"
packages/compiler-zig/zig-out/bin/statorc-zig build "$file" --mode=js -o "$out/replace"
"$out/replace"
```

Node and the Zig binary both print `42 number undefined 44`. The same replacement on the intermediate checker-only implementation triggered the string-tag assertion in `jsrt_string.c:294`.
