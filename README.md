<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img src="assets/logo.svg" alt="stator logo" width="96" height="96">
  </picture>
</p>

> [!NOTE]
> This project is under active development. We need "testing volunteers": try it and report what breaks.

<h1><img src="docs/brand/logo.svg" width="32" height="32" alt="" align="absmiddle"> Stator</h1>

[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=listepo_stator&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=listepo_stator) [![Coverage](https://sonarcloud.io/api/project_badges/measure?project=listepo_stator&metric=coverage)](https://sonarcloud.io/component_measures?id=listepo_stator&metric=coverage) [![Tests](https://img.shields.io/sonar/tests/listepo_stator?server=https%3A%2F%2Fsonarcloud.io&compact_message)](https://sonarcloud.io/component_measures?id=listepo_stator&metric=tests)

An ahead-of-time compiler from TypeScript and JavaScript to native binaries.

Typed code compiles to unboxed machine values. Untyped code compiles too — through a dynamic representation (NaN-boxed values, shape tables, inline caches) — instead of being rejected or heroically analyzed. One pipeline; the mode is a policy layer on top.

This is a research compiler under active construction (spec: [`plan.md`](plan.md); open work: [`plan/`](plan/README.md) and [`roadmap.md`](roadmap.md)). It is not an npm-ecosystem drop-in, and it is not a production JS runtime.

## Two modes

| | `--mode=ts` (default) | `--mode=js` |
|---|---|---|
| Inputs | `.ts` only | `.js` and `.ts` mixed |
| `any`, `eval`, `var`, `Proxy` | compile errors, permanently | untyped code is dynamic; `eval` and `new Function` run in the embedded interpreter |
| Speed | unboxed values inside checked code | same, wherever the checker can infer a type |

```
# Dev (no build step): run the CLI from TypeScript on the pinned Node
node packages/compiler/src/cli/main.ts build app.ts -o app
node packages/compiler/src/cli/main.ts build app.js -o app --mode=js
node packages/compiler/src/cli/main.ts explain app.ts --json

# After `pnpm run build`, the same commands are available as `stator …`
```

Every option can also live in a `stator.config.json` next to where you run the CLI, validated
against a generated JSON Schema; the command line overrides it, and `--no-config` ignores it.
Keys, precedence and an example: [`docs/CONFIG.md`](docs/CONFIG.md).

In `js` mode, `node_modules` packages go through a bundler: `vite-stator`, the default, bundles
them into one tree-shaken module, and its `stator()` Vite plugin makes `vite build` write the
native binary ([`examples/vite`](examples/vite), [`docs/BUNDLER.md`](docs/BUNDLER.md)).

`explain` reports per-construct verdicts: `static`, `dynamic`, `error`, or `not-yet`. Decision tests in `packages/tests/subset/` are that matrix.

## Develop

```
mise install
pnpm install --frozen-lockfile
pnpm run runtime    # libjsrt.a, then libjsrt_std.a and libjsrt_interp.a
pnpm run ci         # the full gate
```

Pinned toolchain, every test harness and the runtime builds: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Docs

| | |
|---|---|
| [docs/README.md](docs/README.md) | index of the spec docs |
| [docs/Home.md](docs/Home.md) | the same index as an Obsidian vault map |
| [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md) | how the pipeline works + usage examples |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | pipeline diagrams (D2) |
| [docs/MODES.md](docs/MODES.md) | `ts` vs `js` |
| [docs/SUBSET.md](docs/SUBSET.md) | what compiles, what is error, what is not-yet |
| [docs/VALUE.md](docs/VALUE.md) | NaN-boxing, shapes, GC rooting |
| [docs/FFI.md](docs/FFI.md) | calling C from TS: extern surface, ABI table, ownership |
| [docs/CONFIG.md](docs/CONFIG.md) | `stator.config.json` keys and precedence |
| [docs/BUNDLER.md](docs/BUNDLER.md) | `vite-stator` and `node_modules` in `js` mode |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | toolchain, test harnesses, runtime builds |
| [plan.md](plan.md) | spec |
| [plan/](plan/README.md) | tasks, one folder per id |
| [AGENTS.md](AGENTS.md) | conventions for humans and agents working in this repo |
| [CONTRIBUTING.md](CONTRIBUTING.md) | short contributor checklist |

## License

Apache License 2.0 — see [LICENSE](LICENSE).

Commercial support: see [PRICING.md](PRICING.md).

The typed standard library includes filesystem, environment, process, time, I/O, encoding and
hashing modules, plus OS threads (`std/thread`) and `Mutex`, `CondVar`, bounded `Channel<T>`
(`std/sync`). Public APIs are TypeScript; native primitives are Zig. See [STD.md](docs/STD.md)
and the ownership and scheduling contract in [THREADS.md](docs/THREADS.md).

## Commercial support

Commercial support and enterprise access are available separately: see [PRICING.md](PRICING.md).
