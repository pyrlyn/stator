---
title: Remaining work
tags:
  - stator
  - reference
---

# Remaining work

State as of 2026-12-31. Stator compiles TypeScript and JavaScript to native binaries today, within
the limits listed in [[SUBSET]] and [[NODE]]. There is no stable release yet ([[Status]]). The large
open threads are compiling the TypeScript compiler itself, replacing the TypeScript implementation
with the Zig one ([[zig-core]]) and engine conformance ([[ENGINE]]).

This is a summary for readers. The records of detail stay where they are: one card per task in
[`plan/`](../plan/README.md), the inventory of the December review in [[BACKLOG]], approved work
without a card in [`roadmap.md`](../roadmap.md). P1 blocks a usable next version, P2 is planned
scope, P3 is polish.

## P1

- [ ] **Concurrent async chains.** Two async chains under `Promise.all` can stop the program with
  "a count fell below zero". Done when the program in the card prints the same result as Node, is a
  golden fixture, and the `promises` benchmark is back at 600 rounds.
  Source: [T76](../plan/T76/task.md).
- [ ] **Compile and run `tsc` natively.** Done when `tsc --version` and `tsc -p` built by Stator
  match Node. Source: [T11.4](../plan/T11.4/task.md), [T11.6](../plan/T11.6/task.md),
  [T11.7](../plan/T11.7/task.md), [T12.3](../plan/T12.3/task.md).
- [ ] **Switch to the Zig compiler.** Done when its gate, lowering and verifier match the TypeScript
  compiler on every fixture and the TypeScript package is removed. Source: [[zig-core]],
  [T41](../plan/T41/task.md), [T62](../plan/T62/task.md), [T63](../plan/T63/task.md).
- [ ] **Pass every TypeScript 7 test.** About three quarters pass in Stator Transpiler. Done when the
  list of passing tests covers the whole suite. Source: [T64](../plan/T64/task.md).
- [ ] **`tsc`-compatible command line and output.** Configuration, CommonJS output, declarations,
  source maps and older targets. Source: [#361](https://github.com/pyrlyn/stator/issues/361),
  [`roadmap.md`](../roadmap.md).
- [ ] **Certify TypeScript, JavaScript and mixed projects separately.**
  Source: [#362](https://github.com/pyrlyn/stator/issues/362).
- [ ] **Engine conformance and evidence.** Interpreter and JIT conformance on each host, comparable
  benchmarks, bounded JIT template lifetime.
  Source: [#363](https://github.com/pyrlyn/stator/issues/363),
  [#364](https://github.com/pyrlyn/stator/issues/364),
  [#365](https://github.com/pyrlyn/stator/issues/365).

## P2

- [ ] **Remaining `js` mode constructs.** `Promise.race`, `delete` on a static shape, `import()` with a
  computed specifier, and the async and generator forms left in T14.4.
  Source: [#387](https://github.com/pyrlyn/stator/issues/387),
  [#389](https://github.com/pyrlyn/stator/issues/389),
  [#390](https://github.com/pyrlyn/stator/issues/390), [T14.4](../plan/T14.4/task.md).
- [ ] **Remaining Node API.** Missing modules and members, and native addons.
  Source: [#393](https://github.com/pyrlyn/stator/issues/393),
  [#394](https://github.com/pyrlyn/stator/issues/394),
  [#398](https://github.com/pyrlyn/stator/issues/398), [[NODE]].
- [ ] **`file:` URLs like Node.** Done when `fileURLToPath` and `pathToFileURL` match Node on the inputs
  in the review notes, Windows paths included. Source: [[2026-12-27-review-notes]].
- [ ] **Newer spindle and zjit.** Both pins are well behind their `main` branches, and the license notes
  describe the pinned commits. Done when the pins and the notes are current and tests and benchmarks
  hold. Source: [`packages/transpiler/build.zig.zon`](../packages/transpiler/build.zig.zon),
  [`packages/engine/build.zig.zon`](../packages/engine/build.zig.zon).
- [ ] **Transpiler speed and memory.** Source: [T58](../plan/T58/task.md),
  [T60](../plan/T60/task.md), [T51](../plan/T51/task.md).
- [ ] **Engine speed and targets.** Interpreter and JIT speed goals, the optimizing tier, WebAssembly
  and Zig output, the conformance matrix. Source: [T70](../plan/T70/task.md),
  [T73](../plan/T73/task.md), [T67.1](../plan/T67.1/task.md) to [T67.5](../plan/T67.5/task.md).
- [ ] **Self-hosting.** Waits for the Zig compiler decision in T41. Source: [[SELF-HOSTING]],
  [T36](../plan/T36/task.md) to [T40](../plan/T40/task.md), [T61](../plan/T61/task.md).

## P3

- [ ] **Web rendering.** Not started. Source: [T13.0](../plan/T13.0/task.md) to
  [T13.6](../plan/T13.6/task.md).
- [ ] **Weekly benchmark noise floor.** Source: [T31](../plan/T31/task.md).
- [ ] **Toolchain pages in step with `package.json`.** [[docs/TOOLCHAIN|TOOLCHAIN]] and
  [`toolchain.md`](../toolchain.md) name older versions of several packages.

## In progress

No feature pull request is open. [#493](https://github.com/pyrlyn/stator/pull/493) to
[#499](https://github.com/pyrlyn/stator/pull/499) are backups of older working copies, not planned
work, and dependency updates are tracked in the
[dependency dashboard](https://github.com/pyrlyn/stator/issues/480).
