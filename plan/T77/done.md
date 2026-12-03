# T77. Build, benchmark and local CI regressions

[PR #357](https://github.com/pyrlyn/stator/pull/357) started at `775edbb7`.

| ID | Commit | Regression and verification |
|---|---|---|
| BUG-001 | `49b070b4` | The TypeScript and Zig output checks deleted an occupied probe file. Both regressions failed with a missing file and now verify its original contents. The case-alias tests determine volume behavior independently. |
| BUG-002 | `6f8b9639` | A missing C compiler left a benchmark directory behind. The test checks for STA0022 and an empty set of scratch directories after failure. |
| BUG-003 | `9706bf59` | Positional names such as `constructor` reached flag lookup and raised STA4072. The CLI tests now observe STA0007 for the missing entry and STA0006 for an extra argument. |
| BUG-004 | `82dfea8e` | Workspace-only setup left lint unable to resolve `astro/tsconfigs/strict`. The local CI script now installs the site lockfile before the gate. |
| BUG-005 | `8a349f7f` | The first full rerun failed on the timer golden. Delaying Node by 120 ms at the first promise changed the logged count from 11 to 8. Starting the interval after the one-shot deadlines gave byte-identical normal and delayed output. Both timer goldens passed normally and under ASan. |

## Check

`pnpm run build`, `pnpm run zig-core:test`, `jactionlint` and `pnpm run ci` exited 0.
The initial checkout needed the site install before lint could pass. The baseline had 867 unit tests.
The final serial run reported:

```text
All matched files use the correct format.
0 clones · 0.0% duplication
Test Files  71 passed (71)
Tests  871 passed (871)
runtime: print corpus matches Node
subset: 1041 fixtures — 1010 passed, 31 expected-fail, 0 failed
golden: 548 fixtures — 548 passed, 0 failed
selfhost: 22 targets match the baseline (136.6 s: explain 33.4 s, smoke 103.2 s)
node-coverage: docs/NODE.md is current
runtime: print corpus matches Node (ASan/UBSan)
golden: 548 fixtures — 548 passed, 0 failed
asan: golden-asan green — recorded 7a2e74c782b2…
```

All four leak checks reported a plateau. The default runtime excludes two ICU fixtures.

`pnpm run bench:record` exited 0 on both revisions and reported `bench: recorded 22 programs`
each time (Apple M3 Max, darwin-arm64, Node 26.7.0, generated C flags `-std=c11 -O2`, five runs
per program). The same-host runtime geometric mean was 155.70 ms on `775edbb7` and 121.63 ms
on `8a349f7f`. Neither regression threshold fired. Host load varied, so these measurements
support the regression check only.
