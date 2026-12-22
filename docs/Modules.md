---
title: Modules
tags:
  - stator
  - module
---

# Modules

One section per package. The TypeScript packages form the pnpm workspace
([`pnpm-workspace.yaml`](../pnpm-workspace.yaml)); `packages/runtime` and `packages/engine` have no
`package.json` and are driven by their justfiles; `packages/compiler-zig`, `packages/transpiler`
and `packages/jstext` are Zig packages built with `zig build`. How the packages import each other
is drawn in [[ARCHITECTURE]].

| Package | Name | Language | Produces |
| --- | --- | --- | --- |
| [[#packages/compiler\|packages/compiler]] | `statorc` | TypeScript | the `stator` CLI and the `statorc/api` library entry |
| [[#packages/runtime\|packages/runtime]] | | C11, Zig | `libjsrt.a` |
| [[#packages/std\|packages/std]] | `@stator/std` | TypeScript, Zig | the `std/*` modules and `libjsrt_std.a` |
| [[#packages/node\|packages/node]] | `@stator/node` | TypeScript | the `node:*` modules of `--node` |
| [[#packages/engine\|packages/engine]] | | Zig | `libjsrt_interp.a` and `stator-engine` |
| [[#packages/vite-stator\|packages/vite-stator]] | `vite-stator` | TypeScript | the bundler adapter and the Vite plugin |
| [[#packages/transpiler\|packages/transpiler]] | | Zig | `stator-transpiler` |
| [[#packages/compiler-zig\|packages/compiler-zig]] | | Zig | `statorc-zig` |
| [[#packages/jstext\|packages/jstext]] | | Zig | a Zig module |
| [[#packages/tests\|packages/tests]] | `@stator/tests` | TypeScript | every test harness |

## packages/compiler

The compiler: command line, frontend, HIR, passes and the C emitter. Its only parser and type
checker is the `typescript` package, used in process.

| Path | Role |
| --- | --- |
| [`src/cli/`](../packages/compiler/src/cli) | argument parsing ([`main.ts`](../packages/compiler/src/cli/main.ts)), the `build` and `explain` drivers, `stator.config.json` loading (`config.ts`), the bundler step, the C compiler invocation |
| [`src/frontend/`](../packages/compiler/src/frontend) | program loading, the module graph, the mode gate (`gate.ts`), `std` and `node:*` resolution, the conversion from the checker's types to HType |
| [`src/hir/`](../packages/compiler/src/hir) | the typed HIR nodes, the HType model and the verifier ([[HIR]]) |
| [`src/lower/`](../packages/compiler/src/lower) | TypeScript AST to HIR |
| [`src/passes/`](../packages/compiler/src/passes) | rewrite, inline, constant folding, dead-code elimination |
| [`src/codegen/`](../packages/compiler/src/codegen) | the C emitter |
| [`src/ffi-gen/`](../packages/compiler/src/ffi-gen) | the FFI binding generator ([[FFI]]) |
| [`src/support/`](../packages/compiler/src/support) | diagnostics, source maps, telemetry, toolchain lookup |
| [`src/api.ts`](../packages/compiler/src/api.ts) | the library entry `statorc/api`: `compile` and `vendorEntry` |
| [`schema/`](../packages/compiler/schema) | the generated JSON Schema for `stator.config.json` ([[CONFIG]]) |

Entry points: `node packages/compiler/src/cli/main.ts` in development;
[`bin/stator.js`](../packages/compiler/bin/stator.js) after `pnpm run build`, which compiles to
`dist/`.

Depends on: `typescript`; at run time the archives built by `packages/runtime`, `packages/std` and
`packages/engine`, and the sources of `packages/std` and `packages/node`.

Related notes: [[HOW-IT-WORKS]], [[MODES]], [[SUBSET]], [[DIAGNOSTICS]], [[docs/TOOLCHAIN|TOOLCHAIN]].

## packages/runtime

The runtime every compiled program links: values, strings, objects and shapes, arrays, maps,
numbers, dates, JSON, regular expressions, promises, iterators, errors and the garbage-collector
glue. The C sources and the Zig memory core are in
[`src/`](../packages/runtime/src).

| Path | Role |
| --- | --- |
| [`include/jsrt_value.h`](../packages/runtime/include/jsrt_value.h) | the value representation generated code and the runtime share ([[VALUE]]) |
| [`include/jsrt.h`](../packages/runtime/include/jsrt.h) | the runtime's C ABI |
| [`include/jsrt_interp.h`](../packages/runtime/include/jsrt_interp.h) | the interface to the interpreter |
| [`vendor/`](../packages/runtime/vendor) | QuickJS-NG's regular-expression engine, fdlibm, Ryū; each has a `VENDOR.md` that `vendor/update.ts` reads |
| [`tests/`](../packages/runtime/tests) | the print corpus `pnpm run test:runtime` compares with Node |
| [`justfile`](../packages/runtime/justfile) | the recipes `runtime`, `runtime-asan`, `runtime-intl`, `runtime-test`, `runtime-test-asan`, `runtime-clean` |

Depends on: `pyrlyn/zgc`, fetched by Zig from the pin in
[`build.zig.zon`](../packages/runtime/build.zig.zon).

Related notes: [[VALUE]], [[NUMERIC]].

## packages/std

The `std/*` library. Each module is a strict TypeScript surface in
[`src/`](../packages/std/src) (`encoding`, `env`, `fs`, `hash`, `io`, `os`, `path`, `process`,
`sync`, `thread`, `time`) over a Zig backing in [`zig/`](../packages/std/zig). The declarations of
the native side are in [`src/native/`](../packages/std/src/native). The `std` recipe of the
[`justfile`](../packages/std/justfile) builds `libjsrt_std.a`, which a program links when it
imports a `std/*` module.

Related notes: [[STD]], [[THREADS]].

## packages/node

The Node platform, used only under `--node`. `src/<id>.ts` is `node:<id>`: `assert`, `buffer`,
`crypto`, `fs`, `module`, `os`, `path`, `perf_hooks`, `process` and `timers`
([`src/`](../packages/node/src)). The modules are strict TypeScript written over `std/*` and are
compiled into the program that imports them.

Related notes: [[MODES]], [[NODE]] (generated coverage), [[node-mode]] (the research behind it).

## packages/engine

The JavaScript engine in Zig: a bytecode interpreter, which runs `eval` and `new Function` inside
compiled programs, and a baseline JIT on `pyrlyn/zjit`. It parses with Stator Transpiler's parser.
The `interp` recipe of the [`justfile`](../packages/engine/justfile) builds `libjsrt_interp.a` and
the `stator-engine` command. The files are described one by one in
[`packages/engine/README.md`](../packages/engine/README.md).

Depends on: `packages/transpiler`, `packages/jstext`, `pyrlyn/zjit`, and the runtime's C ABI.

Related notes: [[ENGINE]], [[INTERPRETER]].

## packages/vite-stator

The default bundler adapter (`--bundler=vite`) and the `stator()` Vite plugin
([`src/index.ts`](../packages/vite-stator/src/index.ts), `adapter.ts`, `plugin.ts`). In `js` mode
it bundles the packages a program imports into one module before the compiler reads it. It calls
the compiler only through `statorc/api`. Vite is a peer dependency.
[`examples/vite`](../examples/vite) uses the plugin.

Related notes: [[BUNDLER]].

## packages/transpiler

Stator Transpiler: a TypeScript parser, binder, type checker and JavaScript emitter in Zig. It
builds the `stator-transpiler` command, whose `check`, `build`, `scan` and `test` subcommands are
described in [`packages/transpiler/README.md`](../packages/transpiler/README.md).
`pnpm run typecheck` builds it and uses it to type-check this repository. The package has its own
[`AGENTS.md`](../packages/transpiler/AGENTS.md), `toolchain.md` and tests.

Depends on: `packages/jstext`, `pyrlyn/coroutines`.

## packages/compiler-zig

The compiler rewritten in Zig on top of Stator Transpiler. Its
[`src/`](../packages/compiler-zig/src) mirrors `packages/compiler/src`, and it builds
`statorc-zig`. It is compared with the TypeScript compiler stage by stage and is not part of the
shipping pipeline.

Depends on: `packages/transpiler`, `packages/jstext`.

Related notes: [[zig-core]], [[SELF-HOSTING]].

## packages/jstext

JavaScript's text semantics over WTF-8 in one Zig file,
[`src/root.zig`](../packages/jstext/src/root.zig): number-to-string conversion, whitespace, UTF-16
length and ordering, and `JSON.stringify` of a string. Shared by `packages/transpiler`,
`packages/compiler-zig` and `packages/engine`. It has no dependencies.

## packages/tests

Every harness, each run by a script in the root [`package.json`](../package.json).

| Folder | What it checks |
| --- | --- |
| `unit/` | vitest unit tests (`pnpm run test`) |
| `subset/` | decision tests: one construct, one mode, one expected verdict (`test:subset`; [[SUBSET]]) |
| `golden/` | programs compiled and compared with the pinned Node byte for byte (`test:golden`) |
| `differential/` | the fuzzer against Node (`differential`) |
| `test262/` | a Test262 slice against a pin; the corpus is fetched, not stored (`test262`) |
| `node-suite/` | a slice of Node's own tests (`test:node-suite`) |
| `leak/` | loops whose memory use must level off (`test:leak`) |
| `ffi/` | FFI builds compared with Node (`test:ffi`) |
| `engine/` | the engine's script corpus and benchmarks (`engine:test`, `engine:bench`) |
| `bench/` | benchmark programs, baselines, memory and profile runs (`bench:record`, `bench:memory`, `bench:profile`) |
| `selfhost/` | Stator run on its own packages (`test:selfhost`) |
| `typediff/`, `zigdiff/` | Stator Transpiler and the Zig compiler against the TypeScript ones (`test:typediff`, `test:zigdiff`); the dump format is in [`zigdiff/HIR-JSON.md`](../packages/tests/zigdiff/HIR-JSON.md) |
| `pack/` | a smoke test of the packed `statorc` package (`test:pack`) |
| `impact/` | test selection from a coverage map (`test:impact`) |
| `support/` | helpers the harnesses share |

Which of these form the gate `pnpm run ci` is listed in [[DEVELOPMENT]] and
[[docs/TOOLCHAIN|TOOLCHAIN]].

## Outside packages/

| Path | Role |
| --- | --- |
| [`examples/todo`](../examples/todo/README.md) | one typed core with a `ts`-mode and a `js`-mode entry |
| [`examples/ffi`](../examples/ffi/NOTES.md) | FFI declaration files and examples for libm, SQLite and `stat` |
| [`examples/vite`](../examples/vite/README.md) | `vite build` writing a native binary through `vite-stator` |
| [`bench/claude-code`](../bench/claude-code/README.md) | the comparison written up in [[CLAUDE-CODE]] |
| [`scripts/`](../scripts) | the checks the `ci` and `typecheck` scripts start with |
| [`ci.sh`](../ci.sh) | the local mirror of the CI workflow |
