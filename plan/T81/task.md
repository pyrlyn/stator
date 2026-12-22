---
status: in progress
priority: P1
complexity: 2
readiness: 0%
agent: OpenAI / GPT-6
---

# T81. Exercise the installed interpreter archive through statorc/api (#359)

## Steps

1. Reproduce STA0011 with the installed tarball.
2. Stage the archive in isolation.
3. Link and run CLI and API outputs outside the workspace.

## Check

Run `pnpm run runtime` and `pnpm run test:pack`. Verify hashes and compare stdout with Node. Run `pnpm run ci` and paired `pnpm run bench:record` before closing.
