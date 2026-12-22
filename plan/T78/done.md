# T78. Audit the 31 expected failures in the subset suite

The original set comes from 088bbef7. Four cases were already green at the
comparison point 161535b0. The arguments pair landed in dbb6733b, JS prototype
mutation in c3356b1a and JS Proxy in 22728612.

Replaying just those 31 cases without the exemption on 161535b0 gave
`4 passed, 0 expected-fail, 27 failed`. The remaining cases break down as follows.

| Change | Cases | What was wrong |
| --- | ---: | --- |
| 6cb95588 | 1 | TS admitted the global Object.setPrototypeOf as dynamic. Both compilers now report STA1107. |
| 52d45e0f | 1 | TS reported the JS deferral for new Proxy. The strict refusal is STA1106. |
| 4badef77 | 2 | JSX files fell through to expression diagnostics. Resolve imports and report STA1111 by extension. See plan-notes 422. |
| 4fdac556 | 2 | Decorators received a generic deferral or a checker complaint. Report STA1112 at the decorator. |
| ca2f6f40 | 20 | Eleven TS fixtures declared externs outside declaration files. Nine JS fixtures hit an unrelated signature first. Give each pair its own ABI contract and assert the actual symbols for direct calls. |
| 478b7d77 | 1 | The JSON boundary test declared an illegal any. Keep the dynamic verdict and narrow from unknown. |

The two already-green JS tests for any and unknown also use separate declaration
files. A dedicated unit test keeps the original invalid second overload covered.
The decision runner and regression thresholds are unchanged.

## Check

The replay list uses the original filenames, one per line.

```sh
cases=$(mktemp)
git grep -l '@expected-fail: true' 088bbef7 -- 'packages/tests/subset/subset_*' | sed 's|.*/||' > "$cases"
pnpm run test:subset --only="$cases"
```

```text
subset: 31 fixtures (filtered from 1060) — 31 passed, 0 expected-fail, 0 failed
pnpm run test:subset --filter=extern_
subset: 96 fixtures (filtered from 1060) — 96 passed, 0 expected-fail, 0 failed
pnpm run test:ffi
ffi: 5 checks — 5 passed, 0 failed, 0 not run
pnpm run build
$ tsc -p packages/compiler/tsconfig.json && node packages/compiler/scripts/copy-frontend-lib.ts
pnpm run zig-core:test
$ zig build test --build-file packages/compiler-zig/build.zig
pnpm run bench:record
bench: recorded 22 programs
pnpm run ci
Test Files  73 passed (73)
Tests  887 passed (887)
subset: 1060 fixtures — 1060 passed, 0 expected-fail, 0 failed
golden: 581 fixtures — 581 passed, 0 failed
selfhost: 23 targets match the baseline
runtime: print corpus matches Node (ASan/UBSan)
golden: 581 fixtures — 581 passed, 0 failed
asan: golden-asan green
pnpm run test:zigdiff
zigdiff: gate: 1597/1625 same, 28 different, 0 refused, 0 crashed
zigdiff: 1626 fixtures, oracle threw on 0
```

All commands exited 0. The same-host comparison against 161535b0 cleared both
benchmark thresholds. Both CI runs skipped two optional Intl fixtures under
the default runtime. The original run had 881 unit tests and 1,033 passing
subset cases with 27 expected failures.

The compilers agree on the 31 decisions, diagnostic codes and lines, and
extern call lists. A separate comparison of `subset_arguments_binding_js.js`
at 161535b0 and on this branch found the same lowering difference and one
verifier difference on each revision. The Zig executable matched Node on
the golden program and a probe with zero, one and two arguments.
