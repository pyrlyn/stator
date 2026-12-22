# T80. Resolve arguments parity between the two compilers

The TypeScript frontend included the checker's extra rest parameter in the function type.
Zig kept the source signature but visited the index twice on invalid HIR. Comparing each
binary with Node exposed two errors that comparing the compilers alone could miss.

| Commit | Regression and correction |
| --- | --- |
| adee71fa | Zig raised STA4072 on an out-of-range literal. The TypeScript backend could truncate or wrap an index. Both now use the runtime's canonical index check before adding the receiver offset. |
| 15c0da6d | A zero-argument call inside a two-argument caller printed `2 false` instead of `0 true`. Both inliners now preserve calls that read the callee's arguments. |
| aded5d30 | Functions with zero and one formal parameters had one and two HIR parameter types. The frontend drops only the extra declarationless rest parameter and retains explicit ones. |
| 040e3453 | The malformed index test reported three problems instead of two. Zig leaves the index to the generic child walk and reports STA4007 followed by STA4043 once each. |

## Check against origin/main at 161535b0

`pnpm run build`, `pnpm run runtime`, `pnpm run ci`, `pnpm run zig-core:test`
and `pnpm run bench:record` exited 0 on both runs. On the same host, the Stator geometric mean across 22 programs went from 108.58 ms to 111.54 ms (+2.73%). The aggregate and individual program checks passed.

```text
Tests  882 passed (882)
runtime: print corpus matches Node
subset: 1060 fixtures — 1033 passed, 27 expected-fail, 0 failed
golden: 581 fixtures — 581 passed, 0 failed
109/109 tests passed
```

The unmodified tree had 881 unit tests and 108 Zig tests. The regular and sanitized
golden runs both passed. Both builds skipped the two optional Intl fixtures.
With Node 26.7.0 as the oracle, the TypeScript and Zig compilers' native outputs for
`packages/tests/golden/js/arguments_binding.js` matched byte for byte.

`pnpm run test:zigdiff --filter=arguments_binding` went from 0/2 identical lowerings
and 7/8 identical verifier results to the following.

```text
zigdiff: gate: 3/3 same, 0 different, 0 refused, 0 crashed
zigdiff: lower: 2/2 same, 0 different, 0 refused, 0 crashed
zigdiff: verifier: 8/8 same, 0 different, 0 refused, 0 crashed
zigdiff: passes: 2/2 same, 0 different, 0 refused, 0 crashed
zigdiff: codegen: 2/2 same, 0 different, 0 refused, 0 crashed
```

`STATOR_TEST_JOBS=3 pnpm run test:zigdiff` exited 0. The only changes in the
disagreement list were the two arguments lowerings and one verifier case removed.
The tracked thresholds were unchanged.

```text
zigdiff: gate: 1591/1625 same, 34 different, 0 refused, 0 crashed
zigdiff: lower: 1243/1267 same, 12 different, 12 refused, 0 crashed
zigdiff: verifier: 5064/5066 same, 2 different, 0 refused, 0 crashed
zigdiff: passes: 1267/1267 same, 0 different, 0 refused, 0 crashed
zigdiff: codegen: 1266/1266 same, 0 different, 0 refused, 0 crashed
```
