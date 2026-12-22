---
status: in progress
priority: P1
complexity: 4
readiness: 0%
agent: OpenAI / GPT-6
---

# T93. Resolve the twelve Zig lowering refusals

## Steps

1. Reproduce the refusals on main and identify the first failing stage for each input.
2. Check the Promise fix in T87 and compare the package graphs with the T41 reference.
3. Resolve virtual modules and share the JavaScript adapter's source preparation with the Zig CLI.
4. Exercise source-backed lowering separately from the verifier and optimizer probe.

## Check

Run the build, CI, benchmark, transpiler and Zig checks against origin/main. Require zero
lowering refusals and crashes, no new differences, and unchanged verification of hand-built
HIR. Compare the package fixtures with Node and check the earlier fixes in a temporary tree.
