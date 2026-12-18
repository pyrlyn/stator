---
title: "Backlog"
tags:
  - stator
  - reference
---

# Backlog

Inventory of what is still open, taken on 2026-12-09. This is not a second plan.

- Task cards: [`plan/`](plan/README.md) and the one-line headings in [`plan.md`](plan.md). A folder with `done.md` is closed. Do not redo it, and do not take a card whose `agent` is already set.
- Approved work that is not carded yet: [`roadmap.md`](roadmap.md).
- Unapproved notes: [`ideas.md`](ideas.md). Nothing there is a task until the creator says so.
- The review behind this list: [[REVIEW|docs/REVIEW.md]].

A card another agent holds is listed so the inventory is complete. It is not a claim on that card.

## Counts

| Source | P0 | P1 | P2 | P3 |
| --- | ---: | ---: | ---: | ---: |
| Open `plan/` cards (34) | 0 | 12 | 14 | 8 |
| GitHub issues that are not those cards (12) | 1 | 6 | 5 | 0 |
| Approved `roadmap.md` items not yet carded (4) | 0 | 0 | 4 | 0 |
| Gaps seen in this review, no card yet (2) | 0 | 0 | 1 | 1 |
| **Rows** | **1** | **18** | **24** | **9** |

`ideas.md` and Phase 8 are not in the counts. They are listed at the bottom as not scheduled.

## Pull requests this inventory was written against

See `docs/REVIEW.md` for the code.

- **#369** Vite 8.4.1. Merged 2026-12-09 as `ea8ceb5bc027dfde7030729ab7769bfb5bc210b2`.
- **#366** ZGC source API (`955f9f8`), CI no longer reading `SKIP_CI_TESTS`, the interpreter archive independent of the release runtime, and the Zig lowering the live zigdiff suite counts. Merged 2026-12-09 as `693b2e6781fd82a9d1f421a58e4164ad4679a1f2`. CI run [48388521006](https://github.com/pyrlyn/stator/actions/runs/48388521006) is green, test steps included. No review threads. No missing upstream zgc API.

Issues #358 and #339 close on the correctness-gate PR: Zig suites run in CI (#339, merged earlier as
#343/#366); the gate job records that every correctness suite executed (#358).

## P0

| Task | Area | Source |
| --- | --- | --- |
| Transpiler: validate the whole emit plan before writing, and support `noEmitOnError`. | transpiler | [#360](https://github.com/pyrlyn/stator/issues/360), `packages/transpiler` driver |

## P1 — plan cards

Held by another agent unless the agent column is empty. Do not claim a held card.

| Id | What | Area | Agent |
| --- | --- | --- | --- |
| T11.4 | js-mode coverage for the `tsc` bundle | compiler | Claude opus |
| T11.6 | `node:*` N1 wrappers | node | Claude opus |
| T11.7 | Node's own test suite through vitest | node | Claude opus |
| T41 | Rewrite the compiler in Zig on stator-ts | compiler-zig | Claude opus |
| T58 | Cut check time 30% and peak memory by half | transpiler | Claude opus |
| T60 | Reduce checking resources and fix verified bugs | transpiler | Codex |
| T62 | Zig compiler on the in-repo transpiler, shared Zig | compiler-zig | Claude opus |
| T63 | Library API for embedding the checker | transpiler | Claude opus |
| T64 | Pass every TypeScript 7 test | transpiler | Claude opus |
| T70 | Interpreter faster than QuickJS and PrimJS | engine | Codex |
| T73 | Warmed JIT faster than V8 on the corpus | engine | Claude fable |
| T76 | Concurrent async chains drive a collector count below zero (`PANIC: collector: a count fell below zero` on `promises.ts`) | runtime | unclaimed |

Source for each row: `plan/<id>/task.md`.

## P1 — GitHub issues

| What | Area | Source |
| --- | --- | --- |
| Ship and smoke-test installable compiler, API, engine, and transpiler artifacts | release | [#359](https://github.com/pyrlyn/stator/issues/359) |
| Finish the documented tsc-compatible CLI, config, and emit contract | transpiler | [#361](https://github.com/pyrlyn/stator/issues/361) |
| Certify TS-only, JS-only, and mixed projects independently | compiler | [#362](https://github.com/pyrlyn/stator/issues/362) |
| Interpreter and JIT conformance, and a native-tier proof, on every supported host | engine | [#363](https://github.com/pyrlyn/stator/issues/363) |
| Paired V8 benchmark evidence; stop comparing unequal aggregates | engine | [#364](https://github.com/pyrlyn/stator/issues/364) |
| Bound bytecode and JIT template lifetime so templates are not immortal | engine | [#365](https://github.com/pyrlyn/stator/issues/365), `docs/ENGINE.md` |

## P2 — plan cards

| Id | What | Area | Agent |
| --- | --- | --- | --- |
| T12.3 | Rolldown's output compiles | compiler | Claude sonnet |
| T14.4 | Async, generators, and the remaining constructs in the compiler | compiler | unclaimed |
| T36 | Bootstrap C snapshot (`statorc.c`) | bootstrap | unclaimed |
| T37 | Stage0/1/2 bootstrap with a fixed-point check | bootstrap | unclaimed |
| T38 | C compiler driver detection | bootstrap | unclaimed |
| T39 | CI job `bootstrap` | bootstrap | unclaimed |
| T40 | `docs/SELF-HOSTING.md` kept true | docs | unclaimed |
| T51 | Shared type layer across checkers | transpiler | unclaimed |
| T61 | Drive `packages/compiler` to `static`/`dynamic` (today: 436× `STA1214`) | compiler | unclaimed |
| T67.1 | Optimizing JIT tier | engine | Claude fable |
| T67.2 | `stator-engine build --target=wasm` | engine | unclaimed |
| T67.3 | WebAssembly runtime inside the engine | engine | unclaimed |
| T67.4 | `stator-engine build --target=zig` | engine | unclaimed |
| T67.5 | Test262 matrix by feature and edition for the engine and `js` mode | engine | unclaimed |

## P2 — issues, roadmap, and one gap

| What | Area | Source |
| --- | --- | --- |
| `--out=<path>` is an unknown flag | CLI | [#338](https://github.com/pyrlyn/stator/issues/338) |
| A repeated value flag silently keeps the last value | CLI | [#337](https://github.com/pyrlyn/stator/issues/337) |
| `stator.config.json` can choose programs; `.env` cannot | CLI | [#336](https://github.com/pyrlyn/stator/issues/336) |
| `createRequire` accepts `file:` URLs Node rejects and keeps `?query` / `#fragment` | node | [#335](https://github.com/pyrlyn/stator/issues/335) |
| `import.meta.url` leaves a backslash unencoded | node | [#334](https://github.com/pyrlyn/stator/issues/334) |
| CommonJS emit | transpiler | `roadmap.md` |
| `.d.ts` emit | transpiler | `roadmap.md` |
| Source maps | transpiler | `roadmap.md` |
| Decorator and target downleveling | transpiler | `roadmap.md` |
| Make the 31 expected-fail subset fixtures pass and drop `@expected-fail`. Local gate: 1041 fixtures, 1010 passed, 31 expected-fail, 0 failed. Mostly `extern`, decorators, `arguments`, prototype mutation, `Proxy`. | compiler | `packages/tests/subset/`, `pnpm run test:subset` |

## P3 — plan cards

| Id | What | Area |
| --- | --- | --- |
| T13.0 | Design the render API and the DOM/CSS subset | web |
| T13.1 | `packages/webapi`: the DOM | web |
| T13.2 | `packages/webapi`: CSS | web |
| T13.3 | Render API and a recording renderer | web |
| T13.4 | `packages/renderer-clay` | web |
| T13.5 | Generated `docs/WEBAPI.md` | web |
| T13.6 | Web-platform-tests for `webapi` | web |
| T31 | Task 6.3 noise floor on the weekly runner's machine | bench |

None of these have an agent. Source: `plan/<id>/task.md`.

## P3 — gap with no card

| What | Area | Source |
| --- | --- | --- |
| `docs/TOOLCHAIN.md` and `toolchain.md` still name older vitest, oxlint, oxfmt, and `@types/node` than `package.json`. The Vite row matches 8.4.1 after #369; the others were already drifted on `main`. | docs | `docs/TOOLCHAIN.md`, `package.json` |

## Not scheduled

These are not tasks. They are here so a later reader does not promote them by accident.

- **Phase 8** stays gated on a named user. `roadmap.md`: do not build it speculatively.
- **`ideas.md` transpiler notes** (native backend, more `tsc` gaps, printer aliases). Not approved.
- **`ideas.md` engine notes** (2026-11-16): plain objects missing `Object.prototype` methods, frozen writes in sloppy mode, array methods staying bound, no typed arrays, computed `length`, holes, `__proto__` / `constructor`, JIT rejecting functions for missing opcodes. Not approved. The correctness panic in T76 is the carded collector bug; these are separate.
- **`gate.ts` TODOs** at lines 3381 and 6321 (iterator `return`/`throw`, iterator methods as values). They belong with T14.4, not as new cards.
