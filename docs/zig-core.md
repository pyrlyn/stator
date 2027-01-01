---
title: "Zig compiler (T41)"
tags:
  - stator
  - module
---

# Zig compiler (T41)

`packages/compiler-zig/` is the Stator compiler rewritten in Zig 0.17 on top of
Stator Transpiler (`packages/transpiler`), which supplies the parser, the binder and the
type checker. It replaces `packages/compiler` (TypeScript, on the `typescript` 6.0.3 API) once every
stage is at parity. Until then `stator build` still runs the TypeScript compiler, which also serves
as the oracle every Zig stage is measured against. Direction and evidence: `plan.md` T41,
`plan-notes.md` §393. It supersedes the Oxc bridge and `tsgo` client of §391–392.

## Layout

`src/` mirrors `packages/compiler/src`:

| Path | Stage | Measured by |
| --- | --- | --- |
| Stator Transpiler `Session` | types, symbols, signatures, flags | `pnpm run test:typediff` |
| `src/frontend/gate*.zig`, `src/support/` | mode gate, diagnostics | `test:zigdiff` gate |
| `src/frontend/{program,graph,modules,location,std,node,narrowing,generics}.zig` | program loading, module graph | `packages/tests/zigdiff/program.ts` |
| `src/lower/` | TS AST → HIR | `test:zigdiff` lower |
| `src/hir/` | HIR model, JSON boundary, verifier | `test:zigdiff` verifier |
| `src/passes/` | rewrite, inline, constfold, dce | `test:zigdiff` passes |
| `src/codegen/` | C emitter | `test:zigdiff` codegen, byte for byte |
| `src/cli/` | flags, `stator.config.json`, build and explain drivers | `packages/tests/zigdiff/cli.ts` |
| `src/ffigen/` | the FFI binding generator | `packages/tests/zigdiff/ffigen.ts` |

### Shared helpers

Look here before writing a helper, since `pnpm run dupes` fails on a second copy. Before writing one
over the AST, look in Stator Transpiler too (`stator_transpiler.syntax`, `stator_transpiler.binder`): `gate_api.isTypeNode`
and `skipParens` are its versions.

| Helper | What it does |
| --- | --- |
| `jstext` (`packages/jstext`, shared with Stator Transpiler) | JavaScript text over WTF-8: `numberToString`, `isSpace`/`trim`, `utf16Length`, `compare`/`less`, `writeJsonString`, `CodePoints`, `Units` |
| `support/ast_walk.zig` | walks a Stator Transpiler AST: `contains` and `collect` with a step function |
| `support/node_field.zig` | reads the field several AST node kinds share under one meaning |
| `support/names.zig` | name lists and C names: `contains`, `lessThan`, `isWord`, `isCIdentifier` |
| `support/package_root.zig` | `isInside` and `exists` for package paths |
| `passes/rewrite.zig` `visiting` | builds a `Rewriter` from a struct's `pub` `expression`, `statement` and `statements` hooks |
| `hir/types.zig` `leaf` | the payload-free `HType` leaves, one per tag |
| `hir/nodes.zig` `UpdatePlace.of` | the update target of an expression, or null |
| `hir/sample.zig` | hand-built HIR for unit tests: `node`, `literal`, `identifier`, `block`, `moduleOf` |
| `lower/boundary.zig` `maybeBoundary`, `boundaryCheck` | the boundary check at a narrowing point or an annotated edge |
| `lower/ctx.zig` `ex`, `st` | allocate an HIR expression or statement node |
| `ffigen/text.zig` `fmt` | allocating `format` for the binding generator |

The emitter (`codegen/emitter.zig`) is a file struct, so its methods are `e.line`, `e.fmt`, `e.slotAt`.

The stages talk to the oracle through a JSON dump of the HIR: `packages/tests/zigdiff/dump-hir.ts`
writes the TypeScript compiler's HIR after lowering and after the passes, and `src/hir/json.zig`
reads it. The format is in `packages/tests/zigdiff/HIR-JSON.md`.

Both compilers use TypeScript 6.0.3 as the lowering reference (T41). Stator enables
`Config.typescript6_inference` when it loads a program. Standalone Stator Transpiler
checks still target TypeScript 7.0.2.

When two types can each absorb the other during union reduction, the TypeScript 6
checker keeps the one it resolved first. For example, if `TypeError` was resolved
before `Error`, a later array of structurally equivalent errors can have element
type `TypeError` even when the first element is an `Error`.

In JavaScript, assigning to `this.x` inside an ordinary function or to `F.prototype.x`
gives the function an instance type alongside its call signature. The instance stays
dynamic in HIR because it has no fixed class layout. A JS prototype method or a getter
copied by `Object.getOwnPropertyDescriptors` can be replaced. Zig lowering keeps the
result of calling either dynamic through local aliases and addition.

## Build, run, test

```sh
cd packages/compiler-zig
zig build                          # zig-out/bin/statorc-zig
zig build test                     # unit tests of every stage
./zig-out/bin/statorc-zig --help   # same CLI as `stator`
```

Stator Transpiler is the in-repo `packages/transpiler`, a path dependency in `build.zig.zon` (plan/T62), so
a fix to it lands in the same change as the compiler code that needs it. The `lib.*.d.ts` files
still come from `packages/compiler/node_modules/typescript/lib`.

From the repository root, with the pinned Node:

```sh
STATOR_ZIG=$PWD/packages/compiler-zig/zig-out/bin/statorc-zig pnpm run test:zigdiff
STATOR_TRANSPILER=$PWD/packages/transpiler/zig-out/bin/stator-transpiler pnpm run test:typediff
```

Both ratchet against a `baseline.json` next to them and fail when a count gets worse. `zigdiff`
reports a stage the binary cannot run as `not ported`, never as passed. On macOS 27 mise's clang
cannot link against the SDK's `.tbd` files; linking Zig-emitted C used `CC=/usr/bin/clang`.

The `synthetic/folds` probe supplies hand-built HIR. It checks both verifier inputs
and the optimization result. Only fixtures with source files contribute to the gate and
lowering counts. Run `pnpm run test:zigdiff --filter=synthetic/folds` to inspect this split.

## Where it stands

These results are from Linux x64 over 1,669 fixtures, 1,668 of them with source files.
`packages/tests/zigdiff/baseline.json` records the same counts, so none of them can get worse.

| Stage | Result |
| --- | --- |
| Gate | 1,660/1,668 identical, 8 different |
| Lower | 1,305/1,306 identical, 1 different, 0 refused |
| Verifier | 5,226/5,226 identical |
| Passes | 1,307/1,307 identical, including the hand-built fold probe |
| Codegen | 1,306/1,306 byte-identical |

What still differs:

| Fixtures | Cause |
| --- | --- |
| `static_method_value_{ts,js}`, `wasm_global_js` | the Zig gate has no rule for a detached static method that reads `this`, nor for `WebAssembly` |
| `import_default_missing_js` | Stator Transpiler reports TS1192 for a `.js` file without imports or exports, which TypeScript 6 takes for CommonJS |
| `out_slot_to_brand_js` | the missing property is reported as TS2741, as in TypeScript 7; TypeScript 6 says TS2345, which JS mode leaves to the run time |
| `commonjs_file_js` | JS mode does not leave TS2580 to the run time |
| `commonjs_require_js` | `require` of a Node built-in without `--node` lacks its second diagnostic |
| `extends_member_js` | Stator Transpiler has no TS8006, TypeScript syntax in a JavaScript file |
| `spread_untyped_call` (lower) | a spread of a dynamic call result keeps a fixed shape |

The CLI bundle group was 9/9 identical in the [T93 run](../plan/T93/done.md).

The separate expression-type comparison is tracked by `packages/tests/typediff/baseline.json`.
The full CLI comparison has no ratchet file. The earlier T41 run matched 595/609 cases,
with 12 TS2882 cases and two `--emit-header` cases outstanding.

## JavaScript packages

The Zig CLI invokes the pinned Node for package imports and CommonJS projects that need a
bundler. It shares the [adapter and vendor planner](BUNDLER.md#5-the-api) with the TypeScript
CLI. The planner currently uses the TypeScript API to find import bindings and rewrite Node
locations. The bridge transfers rewritten sources, input paths and source map segments only.
Stator Transpiler resolves the virtual files, checks the new graph and supplies the Zig gate
and lowerer. Both CLIs report a global `new Proxy()` in JS package code as
[`STA1203`](DIAGNOSTICS.md) at the original source location. A local constructor named
`Proxy` follows ordinary name resolution. Plain graphs, TypeScript mode and `--bundler=none` do not need the bridge.

The internal `lower` command now defaults to Vite in JS mode, as `build` and `explain` do.
`dump-program` continues to compare the unbundled graph. Run
`node packages/tests/zigdiff/cli.ts bundle` after building both the runtime and the Zig CLI.

## Not ported

The vendor planner still needs a native replacement before T41 can remove the TypeScript
compiler. The remaining CLI work includes the Ink TUI, OpenTelemetry, and `STATOR_COMPILE_TIMING`. `packages/vite-stator` calls `statorc/api` in process; with a Zig
compiler it has to call the binary through a JSON protocol instead.

## Enable / disable

Nothing in the shipping pipeline calls the Zig compiler. CI builds it in the `zig suites` job, which
runs `zig-core:test` and `test:zigdiff`. To remove it, delete `packages/compiler-zig/`,
`packages/tests/zigdiff/`, the `zig-core:test` and `test:zigdiff` scripts and their steps in that
job and in `ci.sh`.
