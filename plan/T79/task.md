---
status: in progress
priority: P0
complexity: 2
readiness: 0%
agent: OpenAI / GPT-6
---

# T79. Protect every program input and the output directory (#360)

## Steps

1. Compare an isolated allowJs project with pinned tsc and exercise nested symlinks.
2. Resolve missing descendants and check all outputs against the whole program in the shared planner.
3. Verify diagnostics, unchanged trees and serial/parallel agreement. Document write failures.

## Check

Run `zig build test`, `bash tests/emit/run.sh`, `bash tests/cli/run.sh` and the relevant
`tests/differential.sh` fixtures in packages/transpiler, plus root `pnpm run ci` and
paired `pnpm run bench:record`.
