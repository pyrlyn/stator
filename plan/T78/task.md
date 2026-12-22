---
status: in progress
priority: P1
complexity: 3
readiness: 0%
agent: OpenAI / GPT-6
---

# T78. Audit the 31 expected failures in the subset suite

## Steps

1. Replay the original 31 cases against origin/main without the expected-failure exemption.
2. Separate already landed fixes, compiler defects and invalid test inputs using the mode,
   diagnostics and FFI contracts.
3. Correct confirmed defects in both frontends and exercise each affected decision directly.
4. Verify the full suite and compare the benchmark with the same-host origin/main recording.

## Check

Run `pnpm run build`, `pnpm run ci`, `pnpm run zig-core:test` and `pnpm run bench:record`.
All 31 original cases must pass without an expected-failure marker.
