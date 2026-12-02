# Toolchain

Pins below are the ones in `mise.toml` and the package manifests. `docs/TOOLCHAIN.md` is the longer note (CI stages, environment variables, vendored C, the collector, ICU) and carries the same pins (plan-notes 359). Dependabot and Renovate bump the manifests, not these tables: a bump that moves a pin updates its row in both files.

## Programs

| Program | How to install | Why here | Source |
| --- | --- | --- | --- |
| node | mise (`mise.toml`, 26.7.0) | Dev runtime; the CLI runs TypeScript directly | https://github.com/nodejs/node |
| pnpm | mise (`mise.toml`, 12.15.0) | Workspace installs; also `packageManager` in the root `package.json` | https://github.com/pnpm/pnpm |
| moon | mise (`npm:@moonrepo/cli`, 2.6.5) | Task graph over the pnpm workspace | https://github.com/moonrepo/moon |
| just | mise (`mise.toml`, 1.59.0) | Builds `libjsrt.a`, `libjsrt_std.a` and `libjsrt_interp.a` | https://github.com/casey/just |
| clang, llvm | mise (`conda:clang` and `conda:llvm`, 21.1.8, Linux and macOS) | Compiles the runtime and the emitted C | https://github.com/llvm/llvm-project |
| zig | mise (`mise.toml`, 0.17.1, Linux and macOS; CI installs it on Windows too) | Memory core in `libjsrt.a`, the `std/*` backings, the interpreter (`libjsrt_interp.a`) and Stator Transpiler, which `pnpm run typecheck` builds and runs (plan/T65) | https://github.com/ziglang/zig |
| jactionlint | mise (`mise.toml` pins `github:jdx/jactionlint` 2.6.0; the `static analysis` job installs the same version) | Lint the workflows and composite actions (`static analysis` job, the pre-push hook and `mise x -- jactionlint`) | https://github.com/jdx/jactionlint |
| hk | mise (`mise.toml` pins 2.13.0) | Runs jactionlint as a pre-push hook (`hk.pkl`) | https://github.com/jdx/hk |
| shellcheck | mise (`mise.toml` pins 0.11.0; CI uses the runner image's copy) | Checks `run:` scripts inside jactionlint | https://github.com/koalaman/shellcheck |
| agent-browser | mise (`npm:agent-browser`, 0.43.0) | Browser automation CLI for agents: opens and checks the project site in a real browser | https://www.npmjs.com/package/agent-browser |

## pnpm

| Package | Where | Source | Why here |
| --- | --- | --- | --- |
| typescript 6.0.3 | `packages/compiler` dependency; devDependency of the other TypeScript packages and the root | https://www.npmjs.com/package/typescript | In-process parse and check; `pnpm run build`; its `lib.*.d.ts` are what Stator Transpiler reads for `pnpm run typecheck`; pinned to 6.0.3, not the 7.x Go port |
| typebox 1.4.7 | `packages/compiler` | https://www.npmjs.com/package/typebox | `stator.config.json` schema and validation |
| jsonc-parser 3.3.1 | `packages/compiler` | https://www.npmjs.com/package/jsonc-parser | Locates a syntax error in `stator.config.json` |
| dotenv 18.0.10 | `packages/compiler` | https://www.npmjs.com/package/dotenv | Loads the project `.env` for the CLI |
| ink 8.0.0 | `packages/compiler` | https://www.npmjs.com/package/ink | CLI rendering |
| react 19.3.1 | `packages/compiler` | https://www.npmjs.com/package/react | Ink's renderer |
| @types/react 19.3.0 | root devDependency | https://www.npmjs.com/package/@types/react | Types for the Ink UI |
| @opentelemetry/api 1.10.0 | `packages/compiler` | https://www.npmjs.com/package/@opentelemetry/api | Opt-in tracing (`STATOR_OTEL`) |
| @opentelemetry/exporter-trace-otlp-http 0.301.2 | `packages/compiler` | https://www.npmjs.com/package/@opentelemetry/exporter-trace-otlp-http | OTLP HTTP export |
| @opentelemetry/resources 3.1.1 | `packages/compiler` | https://www.npmjs.com/package/@opentelemetry/resources | Trace resource attributes |
| @opentelemetry/sdk-trace-node 2.12.0 | `packages/compiler` | https://www.npmjs.com/package/@opentelemetry/sdk-trace-node | Node trace SDK |
| vite 8.3.8 | `packages/vite-stator` and `examples/vite` devDependencies; peer `^8.3.2` | https://www.npmjs.com/package/vite | Default bundler; `stator()` plugin |
| vitest 5.1.1 | root and `packages/tests` | https://www.npmjs.com/package/vitest | Unit tests (`pnpm run test`) |
| @types/node 26.6.6 | root devDependency | https://www.npmjs.com/package/@types/node | Node types for the compiler and harnesses |
| oxlint 1.94.0 | root devDependency | https://www.npmjs.com/package/oxlint | Lint |
| oxlint-tsgolint 7.0.2008 | root devDependency | https://www.npmjs.com/package/oxlint-tsgolint | Type-aware oxlint backend |
| oxfmt 0.79.0 | root devDependency | https://www.npmjs.com/package/oxfmt | Format check |
| c8 12.0.0 | root devDependency | https://www.npmjs.com/package/c8 | V8 coverage for `pnpm run test:coverage` |
| cpd 5.4.3 | root devDependency | https://www.npmjs.com/package/cpd | Copy-paste check (`pnpm run dupes`); the Rust engine of jscpd, configured by `.jscpd.json` |
| execa 10.2.1 | root devDependency and `packages/tests` | https://www.npmjs.com/package/execa | Spawns the CLI from unit tests |
| astro ^7.4.13 | `site/` | https://www.npmjs.com/package/astro | Landing page; own lockfile, not `pnpm run ci` |
| @fontsource/ibm-plex-sans 5.3.0 | `site/` | https://www.npmjs.com/package/@fontsource/ibm-plex-sans | Self-hosted sans face |
| @fontsource/ibm-plex-mono 5.3.0 | `site/` | https://www.npmjs.com/package/@fontsource/ibm-plex-mono | Self-hosted mono face |
| playwright-core 1.65.1 | `site/` devDependency | https://www.npmjs.com/package/playwright-core | Browser check of the built site |

`memfs` is not a dependency. It was removed from the root and `packages/tests` manifests (plan-notes 353).

## Zig packages

| Package | Where | Source | Why here |
| --- | --- | --- | --- |
| kxgc (pyrlyn/zgc) 0.1.0 at `ef3b440` | local (`packages/runtime/build.zig.zon`) | https://github.com/pyrlyn/zgc | The collector: deferred reference counting with trial deletion (plan/T66) |
| pyrlyn/zjit at `e90d570` | local (`packages/engine/build.zig.zon`) | https://github.com/pyrlyn/zjit | The engine's JIT backend: IR, register allocation, AArch64 and x86-64 code (plan/T67; GPL-3.0 or commercial) |
| pyrlyn/coroutines 0.1.0 at `65b74e7` | local (`packages/transpiler/build.zig.zon`) | https://github.com/pyrlyn/coroutines | Stator Transpiler's parallel passes (`state_machine.runParallel`) |
| Stator Transpiler, jstext | local (`packages/engine/build.zig.zon`, by path) | `packages/transpiler`, `packages/jstext` | The engine's parser, and TypeScript erasure for `stator-engine` (plan/T67) |
