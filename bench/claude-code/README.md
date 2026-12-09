# Claude Code ahead-of-time comparison

`@anthropic-ai/claude-code` is proprietary. This directory never contains the package, its source, or a binary built from it. `run.ts` downloads a chosen version into a temp directory at run time.

```
node bench/claude-code/run.ts --package-version 2.1.112
```

That runs `stator explain --mode=js --node` and `bun build --compile`, and writes `results/local.json` (gitignored). The measurements from 2026-12-09 are `results/2026-12-09.json` and `results/2026-12-09.md`. The comparison table, the environment, the GitHub issues, and the optimization plan are in [`docs/CLAUDE-CODE.md`](../../docs/CLAUDE-CODE.md).

`2.1.112` is the last published release whose `bin` is `cli.js`. The `latest` dist-tag (`2.1.337` on the day of the run) is a native launcher. The harness explains `cli-wrapper.cjs` when `cli.js` is absent.

This script is not part of `pnpm run ci`.
