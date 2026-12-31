---
title: "Review of pyrlyn/stator"
tags:
  - stator
  - research
---

# Review of pyrlyn/stator

Reviewed 2026-12-09. The local `pnpm run ci` ran on `d17f642` (the `main` CI run
[48274445602](https://github.com/pyrlyn/stator/actions/runs/48274445602) skipped its test
steps). `main` after #369 and #366 is `693b2e6781fd82a9d1f421a58e4164ad4679a1f2`. `plan.md`
is the spec. Open work lives in `plan/<id>/task.md`; this file is a review, not a second
plan. The inventory is [[BACKLOG|BACKLOG.md]].

## Architecture

Stator is an ahead-of-time compiler from TypeScript and JavaScript to a native binary.
One pipeline, two policies at the frontend gate:

- `ts` mode (default) accepts `.ts` only. `any`, `eval`, `new Function`, `Proxy`, prototype
  mutation, `var`, and `arguments` are compile errors. Typed code lowers to unboxed values.
- `js` mode accepts a mixed graph. Untyped code is never rejected; it uses the dynamic
  representation (NaN-boxed values, shapes, inline caches). `eval` and `new Function` run in
  the interpreter (`docs/INTERPRETER.md`). A direct `eval` in sloppy CommonJS stays `STA1206`.
  `ts` mode rejects both, permanently.

Nothing below the gate is supposed to know which mode it was. The stages are: the
`typescript` API (parse and check, in process) → mode gate → typed HIR → passes (inline,
const-fold, dead code) → HIR verifier → C emitter → clang → link `libjsrt.a`.

Packages, in the shape the tree actually has:

| Package | Role | First-party size |
| --- | --- | --- |
| `packages/compiler` | `statorc`, TypeScript | 67 files, 49,863 lines |
| `packages/compiler-zig` | Zig compiler on stator-ts (T41, open) | 106 files, 31,023 lines |
| `packages/transpiler` | stator-ts parser, binder, checker, emitter | 31 files, 35,103 lines |
| `packages/runtime` | C11 ABI plus Zig memory and GC (`src/`, not `vendor/`) | 44 files, 17,362 lines |
| `packages/engine` | Interpreter and baseline JIT | 19 files, 11,005 lines |
| `packages/std`, `packages/node` | `std/*` and `node:*` surfaces | 1,308 and 2,630 lines |
| `packages/tests` | Every harness | 1,118 TypeScript files, 55,681 lines |
| `packages/vite-stator` | Vite plugin and the default bundler adapter | small |

The collector is pyrlyn/zgc, deferred reference counting (Perceus). Stator owns header bits
35–63; bits 0–34 belong to the collector. Diagrams are D2 in `docs/architecture/`, gallery in
`docs/ARCHITECTURE.md`. `docs/HOW-IT-WORKS.md` matches this pipeline.

## Quality

The compiler is strict TypeScript. `tsconfig.json` is locked (`strict`,
`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`,
`erasableSyntaxOnly`). oxlint denies warnings, including `any` and non-null assertions.
jscpd's baseline is empty: the local gate reported 0 clones.

User-facing failures are `STA` diagnostics (`docs/DIAGNOSTICS.md`). A throw that reaches the
CLI is `STA4xxx`, a compiler bug. Golden tests compare stdout to the pinned Node
(`.node-version`, 26.7.0) byte for byte.

Two `TODO` comments remain in compiler source, both in `packages/compiler/src/frontend/gate.ts`:
iterator `return`/`throw` (line 3381) and iterator methods as values (line 6321). Runtime
`src/` has no `TODO`/`FIXME`. Vendored QuickJS-NG, fdlibm, and Ryū were not treated as our
backlog.

The cost of the strictness shows up in self-host. `packages/compiler` explains as `not-yet`:
1× `STA1207`, 2× `STA1213`, 436× `STA1214` (`packages/tests/selfhost/baseline.json`). The
compiler cannot yet compile itself. `std` and `node` targets in that baseline are `static`
or `dynamic`, and the smoke builds of those modules passed.

## Coverage

Local `pnpm run ci` on `d17f642` (Linux x64, Node 26.7.0, clang 21.1.8, Zig 0.17.1), after
`pnpm --dir site install --frozen-lockfile` so oxlint can see `site/tsconfig.json`:

| Step | Result |
| --- | --- |
| `check-node`, `check-js-sources` | pass (v26.7.0; 815 tracked JS files, all exempt) |
| typecheck, lint, dupes | pass (0 clones) |
| `pnpm run runtime` | pass — "pyrlyn/zgc deferred RC (perceus), no LTO" |
| unit tests | 71 files, 871 tests passed |
| `test:runtime` | print corpus matches Node |
| `test:subset` | 1041 fixtures — 1010 passed, 31 expected-fail, 0 failed |
| `test:golden` | 548 passed, 0 failed; 2 `intl_*` fixtures not run (default runtime is not the ICU build; `test:intl` is the job that runs them) |
| `test:selfhost` | 22 targets match the baseline |
| `test:builtins` | 258/324 surface members (80%) |
| `test:node-coverage` | `docs/NODE.md` current |
| `test:leak` | four loops plateaued inside the RSS cap |
| `test:asan` | see the gate section; the ASan runtime print corpus matched Node |

`docs/NODE.md`: **128 / 2370 members covered (5%)** across 58 modules. Slice N1 (`tsc`):
33/37 (89%). Node's own selected tests: 2/17 files pass.

The 31 expected-fail fixtures are pre-implementation decision tests (`@expected-fail: true`),
mostly `extern` FFI edges, decorators, `arguments`, prototype mutation, `Proxy`, and one
`JSON.parse` boundary. The runner reports that count; it does not hide it. Subset had 0
unexpected failures.

GitHub Actions on `main` before this pass (run 48274445602) completed success, but the step
`tests skipped (SKIP_CI_TESTS)` ran and `test:subset`, unit tests, golden, zig, and Test262
did not. Issue #358. That was not a passing suite. The workflows no longer read that variable
(plan-notes 416). CI run
[48388521006](https://github.com/pyrlyn/stator/actions/runs/48388521006) on the head that
became #366 executed those steps, including the Windows frontend jobs and the zig suites,
and finished green.

## Top risks

1. **Collector underflow on concurrent async.** Fixed since: [`plan/T76`](../plan/T76/done.md),
   plan-notes 435. `promises.ts` panicked with `collector: a count fell below zero`.
   Correctness, not a missing feature.
2. **The compiler cannot compile itself.** 436× `STA1214` on `packages/compiler`
   (`packages/tests/selfhost/baseline.json`). T61 is the card that drives that package to
   `static`/`dynamic`.
3. **Node platform is 5% covered.** `docs/NODE.md`. T11.6 and T11.7 are in progress under
   another agent. `createRequire` accepts `file:` URLs Node rejects (#335);
   `import.meta.url` leaves a backslash unencoded (#334).
4. **Two compilers, one checker migration.** `packages/compiler` is the shipping compiler.
   T41, T62, T63, T64, T58, and T60 are all in progress on the Zig compiler and stator-ts.
   They are held by other agents; this review does not take them.
5. **A green CI job used to mean the tests were skipped.** #358. The workflows no longer
   read `SKIP_CI_TESTS`. Run 48388521006 is a green run whose test steps actually executed.
6. **Engine semantics and the baseline JIT.** `ideas.md` (not approved): missing
   `Object.prototype` methods on plain objects, frozen writes, typed arrays, holes,
   `__proto__`. Issue #365: JIT template lifetime. The JIT rejects about a quarter of the
   engine corpus's functions for missing opcodes (`ideas.md`).
7. **Toolchain docs lag the lockfile.** `docs/TOOLCHAIN.md` and `toolchain.md` still name
   older vitest, oxlint, oxfmt, and `@types/node` than `package.json`. Not a behavior bug.
   The Vite row is updated on #369.
8. **Web platform and bootstrap are not started.** T13.0–T13.6 (P3) and T36–T40 (P2) have
   no agent. Phase 8 stays gated on a named user (`roadmap.md`); it is not a task.

## Pull requests reviewed with this pass

- **#369** — Vite 8.3.8 → 8.4.1. Merged 2026-12-09 as
  `ea8ceb5bc027dfde7030729ab7769bfb5bc210b2`. The failure was real: Vite 8.4 types a Rolldown
  source map's `sources` as `(string | null)[]`, and `SourceMapV3` requires `readonly string[]`
  (`packages/vite-stator/src/adapter.ts`). A null source becomes `""` and stays aligned with
  `sourcesContent`. Unit test in `packages/tests/unit/vite-stator.test.ts`. plan-notes 415.
  Vite 8.4 also rewrites a CommonJS `__filename` into an unmapped `import.meta.filename`
  shim; that read takes the next mapped file (plan-notes 418).
- **#366** — ZGC source API. Merged 2026-12-09 as
  `693b2e6781fd82a9d1f421a58e4164ad4679a1f2` (head
  `22ff4dc07e90a6124814c220e1f70ed217ca4ea5`). pyrlyn/zgc#34 is merged. The pin is `955f9f8`
  on zgc main (`packages/runtime/build.zig.zon`), non-generational embedded Perceus, so
  `consumer_metadata_mask` matches Stator's header mask. No `kxgc` left in live code. No
  review threads. There was no missing upstream API. CI run 48388521006 is green, with the
  test steps executed. `packages/tests/unit/zgc-pin.test.ts` locks the doc pin to the zon URL.
