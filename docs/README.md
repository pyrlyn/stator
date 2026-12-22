# Docs

How stator is specified. [`plan.md`](../plan.md) is the spec and the authority, and [`plan/`](../plan/README.md) holds the tasks still open; these files operationalize them. [`BACKLOG.md`](../BACKLOG.md) is the review inventory of what is still open; it does not replace `plan/` or [`roadmap.md`](../roadmap.md).

The docs are an Obsidian vault rooted at the repository; its map of content is [`Home.md`](Home.md).

**Getting started:** [project README](../README.md) → [`HOW-IT-WORKS.md`](HOW-IT-WORKS.md). **Contributing:** [`CONTRIBUTING.md`](../CONTRIBUTING.md), [`DEVELOPMENT.md`](DEVELOPMENT.md).

| File | What it is |
|---|---|
| [REVIEW.md](REVIEW.md) | 2026-12-09 review: architecture, quality, coverage, risks. The task list is [`BACKLOG.md`](../BACKLOG.md) |
| [HOW-IT-WORKS.md](HOW-IT-WORKS.md) | Pipeline narrative + CLI and example walkthroughs (todo, FFI) |
| [EXAMPLES.md](EXAMPLES.md) | `stator explain` on small programs: static, dynamic and refused, with real output |
| [CONFIG.md](CONFIG.md) | `stator.config.json`: every CLI option in one validated file — keys, precedence, discovery |
| [ARCHITECTURE.md](ARCHITECTURE.md) | D2 gallery: pipeline, `stator build`, packages, value boxing |
| [MODES.md](MODES.md) | `--mode=ts` vs `--mode=js`: file acceptance, diagnostics, mixed-graph boundaries |
| [ENGINE.md](ENGINE.md) | `packages/engine` and `stator-engine`: the `interp` and `jit` modes, input languages, the baseline JIT on pyrlyn/zjit, tests and the V8 benchmark |
| [INTERPRETER.md](INTERPRETER.md) | Phase 14 design: the `js`-mode interpreter for `eval` and `new Function` — Zig in the runtime, Stator Transpiler's parser, bytecode; measured spike; Test262 pass rate and the QuickJS-NG comparison |
| [BUNDLER.md](BUNDLER.md) | Phase 12 design: js-mode dependency bundling contract, adapter API, measured spike |
| [SUBSET.md](SUBSET.md) | Feature × mode matrix (`static` / `dynamic` / `error` / `not-yet`) |
| [DIAGNOSTICS.md](DIAGNOSTICS.md) | Sole allocator of `STA` codes — never allocate a code anywhere else |
| [VALUE.md](VALUE.md) | Codegen↔runtime contract: NaN-boxing, shapes, ICs, GC frames |
| [NUMERIC.md](NUMERIC.md) | IEEE-754, Ryū printing, bitwise ToInt32, `**` |
| [HIR.md](HIR.md) | Typed IR: node kinds, HType, `Unknown`, verifier invariants |
| [TOOLCHAIN.md](TOOLCHAIN.md) | Pinned Node/pnpm/LLVM/Zig/just, commands, CI jobs, native libraries |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Setup and the everyday commands |
| [FFI.md](FFI.md) | Calling C from TS: extern surface, ABI table, ownership |
| [STD.md](STD.md) | The `std/*` systems library (`packages/std`): module path, error codes, v0 modules, layers |
| [THREADS.md](THREADS.md) | `std/thread` and `std/sync`: the threading contract |
| [zig-core.md](zig-core.md) | The Zig compiler on Stator Transpiler that replaces the TypeScript one (T41): layout, build, parity per stage, what is not ported |
| [SELF-HOSTING.md](SELF-HOSTING.md) | Planned V-style bootstrap: Stator compiling itself |
| [SELFHOST-DIAGNOSTICS.md](SELFHOST-DIAGNOSTICS.md) | What `test:selfhost` still reports on our own packages |
| [site.md](site.md) | The project site: content, brand tokens, deployment |
| [sonarcloud-setup.md](sonarcloud-setup.md) | SonarCloud scanner configuration |
| [NODE.md](NODE.md) | Generated: Node API coverage by Stator, % per `node:*` module and member (`pnpm run docs:node`) |
| [research/node-mode.md](research/node-mode.md) | T11.0 research: `--node` platform, `std`-first layering, cost and go / no-go (not normative) |
| [CLAUDE-CODE.md](CLAUDE-CODE.md) | Ahead-of-time comparison of `@anthropic-ai/claude-code` 2.1.112: Stator vs `bun build --compile`, with the measured gaps and the optimization plan |

Architecture **source** is D2 in [`architecture/`](architecture/), not Mermaid. Regenerating the SVGs is a docs-tool step (`brew install d2`), not part of `pnpm run ci`. Commands are in [ARCHITECTURE.md](ARCHITECTURE.md).
