# T79. Investigate intermittent Zig optimizer parity failures

Fixed in 06ca9284. The [first run](https://github.com/pyrlyn/stator/actions/runs/50546713659/job/155966417316)
on 7e91e646 reported one different optimization result. A
[retry](https://github.com/pyrlyn/stator/actions/runs/50546713659/job/155972161080)
on the same commit matched all 1,273. The failed job retained the count in its
log but did not publish the fixture report or the pipe boundaries.

## Reproduction

The runner decoded every data event with a fresh UTF-8 decoder. Pipe reads can
end inside a character. This changes the string compared with the oracle, even
when the bytes written by the compiler are identical.

1. Run `pnpm run test:zigdiff --filter=synthetic/folds` to produce the lowered and
   optimized dumps under `.cache/zigdiff/oracle/<stamp>/synthetic_folds`.
2. Capture the raw stdout of `statorc-zig passes <lowered.json>`. All 109,220,048
   bytes matched `optimized.json` on the reproduction input.
3. Relay that output through `runProcess` in two writes, with the first write
   ending after 17,915,904 bytes. This separates D9 and A1 in the literal
   `١`. The old reader produced `��`. Moving the split one byte earlier or
   later preserved the literal. The fixed reader matched the oracle in all
   three cases. These offsets describe the controlled replay. The original
   CI split is unknown.

The same relay via `STATOR_ZIG` checked the bytes against the oracle before
forwarding them. Only the read boundary changed. Both stdout and stderr now
use Node's streaming UTF-8 decoder. The optimizer, comparison and ratchet are
unchanged.

## Check

```text
pnpm run test packages/tests/unit/test-parallel.test.ts
Before: AssertionError: stdout changed across reads
After:  Tests  4 passed (4)

pnpm run test:zigdiff --filter=synthetic/folds (forced split)
Before: zigdiff: passes: 0/1 same, 1 different, 0 refused, 0 crashed
After:  zigdiff: passes: 1/1 same, 0 different, 0 refused, 0 crashed

pnpm run build
$ tsc -p packages/compiler/tsconfig.json && node packages/compiler/scripts/copy-frontend-lib.ts
pnpm run zig-core:test
$ zig build test --build-file packages/compiler-zig/build.zig
pnpm run test:zigdiff
zigdiff: passes: 1267/1267 same, 0 different, 0 refused, 0 crashed
zigdiff: 1626 fixtures, oracle threw on 0
pnpm run ci
Tests  882 passed (882)
subset: 1060 fixtures — 1033 passed, 27 expected-fail, 0 failed
golden: 581 fixtures — 581 passed, 0 failed
asan: golden-asan green
pnpm run bench:record
bench: recorded 22 programs
```

All final commands exited 0. The unmodified 161535b0 comparison had 881 unit tests
and the same subset and golden results. Both default runs skipped two Intl fixtures.
Full zigdiff reports before and after were byte-identical without the forced split.
The pass count here comes from main, which does not include the six additional
optimization cases from #462. No same-host benchmark threshold was exceeded.
