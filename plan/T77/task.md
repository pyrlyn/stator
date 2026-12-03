---
status: in progress
priority: P0
complexity: 3
readiness: 0%
agent: OpenAI / GPT-6
---

# T77. Fix reproducible build, benchmark and local CI failures

Preserve files in output directories, report invalid inputs through the existing CLI
diagnostics and make a clean checkout follow the same setup as CI.

## Steps

1. Record the unmodified build, tests, lint, type checks and benchmarks on origin/main.
2. Reproduce output probe collisions in both compilers and check case sensitivity independently.
3. Check failed benchmark cleanup, positional CLI arguments and the local CI bootstrap.
4. Add a failing regression for each confirmed bug, fix it in isolation and update the related docs.

## Check

Run `pnpm run build`, `pnpm run ci`, `pnpm run zig-core:test`, `jactionlint` and
`pnpm run bench:record` against the same-host recording from origin/main.
