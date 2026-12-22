---
status: in progress
priority: P1
complexity: 4
readiness: 0%
agent: OpenAI / GPT-6
---

# T92. Unify the lowering reference for JavaScript constructors and equivalent types

## Steps

1. Compare both pinned TypeScript versions on the four inputs left after T91 and check T41's oracle contract.
2. Test JavaScript function instances and the representative chosen for equivalent interfaces.
3. Correct the compiler's inference without changing the standalone transpiler's target.
4. Check the independent branch and a temporary copy with the earlier fixes applied.

## Check

Verify the four inputs against the chosen reference and Node. Run the build, CI, benchmark,
Zig and differential checks against origin/main. Compare upstream results by test ID and
retain the project's thresholds. Require zero new losses and matching lowering on the four inputs.
