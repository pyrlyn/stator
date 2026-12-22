---
title: Overview
tags:
  - stator
  - overview
---

# Overview

Stator is an ahead-of-time compiler that turns TypeScript and JavaScript into native binaries.
Typed code compiles to unboxed machine values. Untyped code compiles too, through a dynamic
representation (NaN-boxed values, shape tables, inline caches), instead of being rejected.

It is a research compiler under active construction. Every package is at version `0.0.0` and
nothing is published to a registry. It is not a drop-in for the npm ecosystem and not a production
JavaScript runtime. The scope decision behind it is recorded in [[NICHE]].

## Two modes, one pipeline

| | `--mode=ts` (default) | `--mode=js` |
| --- | --- | --- |
| Inputs | `.ts` only | `.js` and `.ts` in one module graph |
| `any`, `eval`, `var`, `Proxy` | compile errors | untyped code is dynamic; `eval` and `new Function` run in the embedded interpreter |

The mode is a frontend policy: which files are accepted, which diagnostics fire and how unresolved
code is typed. Nothing below the mode gate knows the mode. `--node` is a second, independent
policy: under it `node:*` imports resolve to the project's own `packages/node`. The full rules are
in [[MODES]]; what each construct compiles to in each mode is in [[SUBSET]].

The pipeline, from [[HOW-IT-WORKS]]: the `typescript` API parses and type-checks in process, the
mode gate applies the policy, lowering produces typed HIR ([[HIR]]), the passes run, the C emitter
writes C, a C compiler builds it and the result links against the runtime archive `libjsrt.a`
([[VALUE]] is the contract between generated code and the runtime). Diagrams are in
[[ARCHITECTURE]].

## What works today

- `build` and `explain`, run from TypeScript on the pinned Node with no build step
  ([[HOW-IT-WORKS#CLI usage]]). `explain` reports a verdict per construct: `static`, `dynamic`,
  `error` or `not-yet` ([[EXAMPLES]]).
- Options on the command line or in `stator.config.json` ([[CONFIG]]).
- Calling C from TypeScript, and building a static library with a C header ([[FFI]]).
- The `std/*` library: environment, paths, process, synchronous filesystem, time, OS, I/O,
  encoding and hashing, plus OS threads and synchronization ([[STD]], [[THREADS]]).
- The Node platform under `--node`; coverage per `node:*` module and member is generated into
  [[NODE]].
- In `js` mode, `node_modules` packages bundled through `vite-stator` ([[BUNDLER]]), and `eval`
  and `new Function` through the interpreter linked into the binary ([[INTERPRETER]],
  [[ENGINE]]).

## What is not finished

- Open tasks live in [`plan/`](../plan/README.md), in the phase order of the spec,
  [`plan.md`](../plan.md). [`roadmap.md`](../roadmap.md) holds approved work that has no task yet,
  and [[BACKLOG]] is the inventory from the review in [[REVIEW]].
- The Zig compiler in `packages/compiler-zig` is measured stage by stage against the TypeScript
  compiler, and nothing in the shipping pipeline calls it yet ([[zig-core]]).
- Compiling the compiler with itself is planned ([[SELF-HOSTING]]); what `test:selfhost` still
  reports is in [[SELFHOST-DIAGNOSTICS]].
- A direct `eval` in a sloppy CommonJS module is a `not-yet` diagnostic ([[DIAGNOSTICS]]).

## Related pyrlyn projects

These are the ones this repository depends on, pinned by commit in the `build.zig.zon` files:

| Project | Used by | For |
| --- | --- | --- |
| `pyrlyn/zgc` | [`packages/runtime`](../packages/runtime/build.zig.zon) | the garbage collector |
| `pyrlyn/zjit` | [`packages/engine`](../packages/engine/build.zig.zon) | the baseline JIT backend |
| `pyrlyn/coroutines` | [`packages/transpiler`](../packages/transpiler/build.zig.zon) | a Zig dependency of Stator Transpiler |

[[site]] is the project's page for the pyrlyn website; it is copied to `pyrlyn/landing`.

Third-party code is vendored under [`packages/runtime/vendor`](../packages/runtime/vendor):
QuickJS-NG's regular-expression engine, fdlibm and Ryū.

## Where to go next

[[Home]] lists every note. [[Modules]] describes each package. [[DEVELOPMENT]] has the setup and
the commands.
