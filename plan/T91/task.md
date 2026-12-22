---
status: in progress
priority: P1
complexity: 4
readiness: 0%
agent: OpenAI / GPT-6
---

# T91. Check the seven remaining lowering differences against both TypeScript versions

## Steps

1. Compare the seven T90 inputs with TypeScript 6.0.3 and the transpiler's TypeScript 7.0.2 reference.
2. Reproduce inference errors with small checkJs programs and verify them against the reference.
3. Fix confirmed errors in the responsible layer. Test both diagnostics and lowering.
4. Recheck the independent branch and a temporary copy with the preceding fixes.

## Check

Run the compiler build, runtime, CI and same-host benchmark gates against origin/main.
Run the Zig compiler tests, full zigdiff, transpiler tests, differential checks and upstream
TypeScript ratchet. Report the result for each input and keep the comparison thresholds intact.
