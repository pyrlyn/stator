---
status: in progress
priority: P1
complexity: 2
readiness: 0%
agent: OpenAI / GPT-6
---

# T82. Emit export assignments in NodeNext CommonJS files (#361)

## Steps

1. Compare emitted files and execution against tsc 7.0.2.
2. Reuse the project resolver’s file format.
3. Cover explicit .cts and package.json context.

## Check

Run the transpiler Zig tests and CommonJS fixture against pinned Node and tsc. Run `pnpm run ci` and paired `pnpm run bench:record` before closing.
