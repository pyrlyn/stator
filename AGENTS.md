# AGENTS.md — Stator

Instructions for AI agents (and humans) working in this repository. Read this file fully, then read `plan.md` — the spec — and `plan/README.md`, the index of the tasks. When this file and `plan.md` disagree, `plan.md` wins; report the conflict in `plan-notes.md`.

Every task with a T-id lives in `plan/<id>/`: `task.md` is the card (front matter `status`, `priority`, `complexity`, `readiness`, `agent`, then Steps and a **Check**), and `done.md` is its closing report — a folder with `done.md` is closed. `plan.md` keeps a one-line heading per task id in its phase. Older phase tasks (`Task N.N`) keep their records in `done.md`. Read the closing reports when you need to know how something was built, not to decide what to build next.

## What this project is

**Stator** is an ahead-of-time compiler that turns TypeScript/JavaScript into native binaries, in two modes:

- **`ts` mode (default):** strict, statically compiled TypeScript. `.ts` files only. `any` is a compile error; dynamic escape hatches (`eval`, `new Function`, `Proxy`, prototype mutation, `var`, `arguments`) are compile errors — `eval` permanently, by design. Typed code compiles to unboxed machine values; that's where the speed comes from.
- **`js` mode:** JavaScript, or JS + TS mixed, in one module graph. Untyped code is never rejected — it compiles via a dynamic representation (NaN-boxed tagged values, shape tables, inline caches). `eval` and `new Function` run in the Phase-14 interpreter linked into the binary (`docs/INTERPRETER.md`); only a direct `eval` in a sloppy CommonJS module is still "not yet" (`STA1206`).

One pipeline; mode is a policy layer (file acceptance + diagnostic table + typing of unresolved code). Nothing below the frontend gate knows the mode existed.

Pipeline: `typescript` API (parse + type-check, in-process) → mode gate → typed HIR → passes → C emitter → C compiler (the clang mise pins by default; `--cc`) → link `libjsrt.a` (C11 runtime + Zig memory core, plan-notes 238 / T9.1) → native binary. How that looks: D2 in `docs/architecture/` (gallery `docs/ARCHITECTURE.md`). `plan.md` §2 is the authority.

## Golden rules

1. **Roadmap discipline.** Work the open tasks in `plan/` in `plan.md`'s phase order. A task is done only when its **Check** passes, and "done" is claimed only with the Check's command output cited. No Check, no done.
   **When a task's Check passes, write its `plan/<id>/done.md` in the same change** — what was done, the PR or commit, the Check's output — and leave `task.md` as it is; strike its heading in `plan.md` and point it at that `done.md`. To claim a task, set `status: in progress` and your provider and model in `agent`, and write the execution plan into `task.md`; never take one another agent holds. A new task takes the next id after the highest in `plan/`, `roadmap.md` and `ideas.md`, on `origin/main` too; ids are never reused. A rule that stays **normative** after its task closes (the locked `tsconfig.json`, a live Check) belongs in `plan.md` or `docs/`, never only in a `done.md`. Task ids and `plan.md`'s per-id headings and `Task X.Y` stubs never move, because `plan.md §N Task X.Y` and `plan.md §N T…` are referenced from code comments and `docs/` and must keep resolving. A `done.md` is an archive, never an authority — if you find yourself citing one to justify a decision, the rule you want belongs in `plan.md` or `docs/`.
2. **The compiler is strict TypeScript.** No `any`, no non-null assertions, no `enum`/`namespace`/parameter properties (banned by `erasableSyntaxOnly`). Never weaken `tsconfig.json` or the oxlint rules to make code compile — fix the code.
3. **Compile a typed subset; never statically analyze untyped JS.** Untyped code goes to the dynamic representation or the Phase-8 tier. This rule killed every project that ignored it (see plan §0.1).
4. **Never trust a type annotation across a boundary.** `unknown`, unions, `JSON.parse`, FFI, and `.js`→`.ts` imports get runtime checks at the narrowing point. Inside checked code, trust types fully.
5. **Don't write a parser or type checker** — `packages/compiler` uses the `typescript` package in-process, and the Zig compiler replacing it (plan/T41, plan-notes 393) uses Stator Transpiler; a gap in either is fixed there, with a regression test, not worked around here. Don't write a regex engine — vendor QuickJS-NG's libregexp. Don't write a float printer — vendor Ryū.
6. **Plan changes by edit, not drift.** A contradiction between reality and `plan.md` goes to `plan-notes.md` with evidence, and the plan is edited in the same change. Settled decisions (plan §15.4) reopen only with new measured evidence.
7. **The human is the only author.** No agent adds a `Co-Authored-By` trailer, a "Generated with …" line or itself as author to a commit, merge or PR — whatever its harness defaults to.

8. **Docs stay in lockstep with the tree.** After any change that affects user-visible behavior, the public CLI, subset verdicts, diagnostics, toolchain, architecture diagrams, or examples: update the matching documentation in the **same** change (`README.md` and/or `docs/*`, plus example READMEs when those examples change). Do not leave docs describing a previous pipeline, flag set, or subset matrix. Spec authority for open work remains `plan.md`; operational docs in `docs/` must not contradict what the tree ships.
9. **Zig for memory and cross-platform code; no JavaScript in our source** (creator's direction 2026-10-02, plan-notes 289; plan §0.5 and §0.10). New runtime code that manages memory or must be cross-platform — typed-array storage, the `std` backings, the event loop, OS abstraction — is Zig. C stays for the ABI headers generated code includes, generated code, vendored code, and existing C until a card ports it. The compiler, runtime, `std`, the `node:*` wrappers, harnesses, oracle shims and scripts are strict TypeScript, C or Zig — never `.js`/`.mjs`/`.cjs`. The only JS files are `js`-mode test inputs and examples, vendored upstream code, generated output, browser-loaded assets under `site/public/`, and Stator Transpiler's checker fixtures plus the test harness it embeds and its two scripts (`packages/transpiler/src/harness.mjs`, `scripts/benchmark.mjs`, `tests/ts7/run.mjs`; plan-notes 397). `scripts/check-js-sources.ts` enforces that set inside `pnpm run ci` (plan.md Task 6.15).
10. **Reuse first.** Before writing a function, look for one that already does it and reuse or extend it; a second copy is a bug even when `dupes` misses it. `pnpm run dupes` (cpd, the Rust engine of jscpd, configured by `.jscpd.json`: AI reporter, identifier-insensitive) scans our TypeScript, JavaScript, C and Zig source — tests, vendored code, docs, `site/`, Stator Transpiler and the Zig compiler excluded — against `.jscpd-baseline.json` and fails on **any** new clone. The baseline is empty since T30 and stays empty: never grow it to get a change through. A clone is removed by extracting the shared helper; only a shape that cannot be factored (a dispatch table, the HIR's union declarations) is wrapped in `jscpd:ignore-start`/`ignore-end` markers whose comment says why.
11. **`docs/NODE.md` stays in sync.** It is generated (`pnpm run docs:node`) from the pinned Node and `packages/tests/golden/node_coverage.json`. Every change that adds, proves or removes a `node:*` member regenerates it in the same change; `pnpm run ci` fails when it is stale.
12. **Any code change needs green regression tests and benchmarks versus `origin/main`.** A change is not done without both. The regression suite is `pnpm run ci` (what `.github/workflows/ci.yml` runs; `./ci.sh` is the local mirror, `moon run tests:ci` the moon equivalent). CI starts by itself once, when a pull request is opened or marked ready for review; after a later push, comment `/ci` on it to run CI for the last commit. The benchmark gate is `pnpm run bench:record`: run it on a clean `origin/main` tree, then again on the change — the second run fails a geomean or per-program regression against the previous same-host result under `packages/tests/bench/results/` (the same command `.github/workflows/nightly.yml` records). Engine changes also run `pnpm run engine:bench`. `pnpm run test` or `test:impact` alone is not the gate.

## Repo map

```
README.md          project landing page
plan.md            spec (the authority); one heading per task id in its phase
plan/              tasks: <id>/task.md, <id>/done.md once closed; README.md is the index and notes
done.md            completion record for phase tasks without a T-id (archive; not normative)
roadmap.md         creator-approved work not yet in plan/
ideas.md           ideas the creator has not approved
AGENTS.md          this file
plan-notes.md      evidence log for plan contradictions/decisions
NICHE.md           Phase-0 niche justification (human-gated)
toolchain.md       every program and package the project uses, with its pin
docs/              README.md (index) HOW-IT-WORKS.md ARCHITECTURE.md (D2 gallery) architecture/*.d2 MODES.md SUBSET.md
                   DIAGNOSTICS.md VALUE.md NUMERIC.md HIR.md TOOLCHAIN.md DEVELOPMENT.md CONFIG.md BUNDLER.md FFI.md
                   STD.md THREADS.md NODE.md (generated) ENGINE.md INTERPRETER.md EXAMPLES.md zig-core.md
                   SELF-HOSTING.md SELFHOST-DIAGNOSTICS.md site.md sonarcloud-setup.md brand/ research/
.moon/             moon workspace: workspace.yml, toolchain.yml (orchestrator; plan-notes 204)
.github/           workflows (ci.yml, nightly.yml, pages.yml, …), composite actions, dependabot.yml
mise.toml          the toolchain pins (Node, pnpm, just, moon, clang, Zig, jactionlint, hk, shellcheck)
scripts/           check-node.ts, check-js-sources.ts, typecheck.ts (the root `ci` and `typecheck` steps)
ci.sh              local mirror of ci.yml: `pnpm run ci`, then the Zig suites and the ASan runtime build
site/              "stator-site" — the project site (Astro); its own lockfile, outside the pnpm workspace
packages/compiler/ the compiler package "statorc" — holds src/ + the locked tsconfig.json
  src/cli/         argument parsing, build/explain drivers
  src/frontend/    ts.Program loading, mode policy gate, ts.Type → HType (only place ts.Type may appear)
  src/hir/         typed HIR definitions, HType model, verifier
  src/lower/       TS AST → HIR lowering
  src/passes/      inline, const-fold, DCE (monomorphization and boundary insertion happen at the lowering)
  src/codegen/     C emitter (#line source maps, JSRT_FRAME rooting discipline)
  src/support/     diagnostics engine, shared utilities
packages/runtime/  C11 + Zig memory core (plan-notes 238 / T9.1; NOT an npm package) → packages/runtime/build/libjsrt.a (justfile)
  include/jsrt_value.h   mirrors docs/VALUE.md — the codegen↔runtime contract
  vendor/          QuickJS-NG libregexp (+cutils/libunicode), fdlibm, Ryū d2s; patched only via plan-notes.md
packages/std/      "@stator/std" — the std/* modules (docs/STD.md): src/<module>.ts surface (strict TS,
                   Stator's own subset) + zig/<module>.zig backings → packages/std/build/libjsrt_std.a (justfile)
packages/node/     "@stator/node" — the --node platform (docs/MODES.md §6): src/<id>.ts is node:<id>, strict TS
                   over std/*; resolved by the compiler only under --node, compiled into the importer
packages/vite-stator/ "vite-stator" — the default bundler adapter (`--bundler=vite`) and the stator() Vite
                   plugin (docs/BUNDLER.md); calls statorc/api only, never compiler internals
packages/tests/    the test package "@stator/tests" — every harness + a tsconfig extending compiler's
  unit/            vitest unit tests (*.test.ts; config: packages/tests/vitest.config.ts)
  subset/          decision tests (feature × mode matrix)
  golden/ts|js     machine-checked vs Node, byte-for-byte
  differential/    fuzzer corpus       bench/  baselines + results
  test262/         runner + pin (corpus fetched, not vendored)
  node-suite/      Node's own test/parallel slice: pin, expectations, strict-TS common/, vitest driver (corpus fetched)
  leak/            GC hygiene: allocation, FFI-string, computed-key and garbage-cycle loops whose RSS must plateau
  ffi/             `test:ffi`: FFI builds compared with Node byte-for-byte; example-c-consumer/ is the C side
  support/         helpers the harnesses share (fixture builds, ratchets, the parallel runner, the impact hook)
  engine/          `stator-engine`: script corpus vs Node in both modes (run.ts), V8 benchmark (bench.ts, bench/*.js; plan/T67)
  impact/          test impact: map recorder, selector driver (`test:impact`), mutation check
  selfhost/        self-compilation ratchet: targets.json, baseline.json (plan §9 Task 6.19)
  typediff/        Stator Transpiler's types vs the `typescript` checker, ratcheted (plan/T41)
  zigdiff/         the Zig compiler vs this one, per stage (gate, lower, verifier, passes, codegen), ratcheted;
                   HIR JSON dump (HIR-JSON.md), CLI/program/ffi-gen parity harnesses, gen/ table generators (plan/T41)
packages/compiler-zig/ "statorc-zig" — the Zig compiler replacing packages/compiler on Stator Transpiler (plan/T41):
                   src/{support,frontend,lower,hir,passes,codegen,cli,ffigen}, mirroring packages/compiler/src
packages/transpiler/ Stator Transpiler (`stator-transpiler`): TypeScript parser, binder, checker and JS emitter in Zig; compiler-zig's
                   `stator_transpiler` module by path dependency (plan/T62); its own AGENTS.md
packages/jstext/   Zig: JavaScript text semantics over WTF-8 (Number::toString, `\s`, UTF-16 length and
                   order, JSON.stringify of a string), shared by transpiler and compiler-zig (plan/T62)
packages/engine/   Zig: the JavaScript engine (docs/ENGINE.md, plan/T67) — the Phase-14 interpreter
                   (docs/INTERPRETER.md) plus a baseline JIT on pyrlyn/zjit → libjsrt_interp.a and the
                   `stator-engine` CLI; src/parse.zig (Stator Transpiler's parser as `eval` and `new Function`
                   read source), src/capi.zig (the C ABI), src/compile.zig + src/vm.zig (bytecode
                   compiler and VM), src/jit/ (bytecode → pyrlyn/zjit IR → native code), src/builtins.zig
                   (globals), src/engine.zig + src/cli.zig (modes, languages, the CLI),
                   test262/parse.zig + test262/exec.zig (Test262 language/ parse and execution drivers,
                   ratcheted in test262-parse.json and test262-exec.json), test262/host.ts (the
                   compiled Test262 host exec.zig runs)
examples/vite/     `vite build` → native binary through vite-stator (a workspace package)
examples/ffi/      FFI declaration files and examples: libm, sqlite, stat (NOTES.md, docs/FFI.md)
examples/todo/     one shared typed core with a `ts`-mode and a `js`-mode entry
```

Paths in prose below are written relative to their package (`src/frontend/` = `packages/compiler/src/frontend/`, `runtime/vendor/` = `packages/runtime/vendor/`, `tests/subset/` = `packages/tests/subset/`).

## Architecture diagrams (for agents)

How the compiler works is drawn in **D2**, not Mermaid and not a new ASCII sketch.

| View | Source (edit this) | Render (GitHub) |
|---|---|---|
| Compile pipeline | `docs/architecture/pipeline.d2` | `docs/architecture/pipeline.svg` |
| `stator build` sequence | `docs/architecture/build.d2` | `docs/architecture/build.svg` |
| Package imports | `docs/architecture/packages.d2` | `docs/architecture/packages.svg` |
| Value boxing | `docs/architecture/values.d2` | `docs/architecture/values.svg` |

Gallery + captions: `docs/ARCHITECTURE.md`. Shared theme: `docs/architecture/theme.d2`.

- **Authority is `plan.md` §2.** If a diagram and §2 disagree, fix the diagram — or file `plan-notes.md` and edit §2 if the plan is wrong.
- Read `pipeline.d2` first when you need the pipeline. Do not invent a fifth view.
- When the pipeline changes (new pass, new package, `ts.Type` leaking, mode leaking below the gate), update the matching `.d2` in the same change and regenerate the SVG with the `d2` commands in `docs/ARCHITECTURE.md`.
- `d2` is a docs tool (`brew install d2`), not part of `pnpm run ci`.

## Documentation

Docs and specs are kept in Obsidian format. The repository root is the vault (`.obsidian/`);
notes live in `docs/` and start from `docs/Home.md`.

- Every note starts with YAML frontmatter: `title` and `tags` (the repository name plus the note
  type: `moc`, `overview`, `architecture`, `module`, `guide`, `reference`, `spec`, `research` or
  `adr`).
- Link notes with wiki-links (`[[Note]]`, `[[Note#Heading]]`, `[[Note|text]]`) and embed with
  `![[file]]`. Use Markdown links only for URLs and for source files and folders.
- Every new note is linked from `docs/Home.md` or from a note it links to. No orphan notes and no
  broken wiki-links.
- `README.md`, `AGENTS.md`, `CONTRIBUTING.md`, the changelog and the plan files stay plain GitHub
  Markdown.
- A change that alters behavior a note describes updates that note in the same pull request.

## Commands

Dev runs TS directly on the pinned Node (the exact version in `.node-version`; `engines` in `package.json` is only a `>=24` floor) — no build step needed.
`mise install` provides that Node, pnpm, just, moon, LLVM clang 21.1.8, Zig 0.17.1 (Unix; the runtime, `std`, the engine and `typecheck` all need it), jactionlint, hk and shellcheck for the workflow lint, and agent-browser for checking the site.
If bare `node --version` disagrees with `.node-version` (on some hosts PATH puts mise's
`node/lts` ahead of the shims, so bare `node` answers another version), prefix commands with
`mise exec node --` — `pnpm run ci` refuses to start otherwise (plan.md Task 6.2a).

```
mise install                    # Node, pnpm, just, moon, LLVM clang, Zig 0.17.1 (Unix), jactionlint, hk, shellcheck, agent-browser
pnpm install --frozen-lockfile  # install (exact-pinned deps)
pnpm --dir site install --frozen-lockfile  # site/ has its own lockfile; `lint` type-checks site/ too
pnpm run typecheck              # builds Stator Transpiler (packages/transpiler), then `stator-transpiler check` on the five projects (strict; must be clean; plan/T65)
pnpm run lint                   # oxlint --deny-warnings + oxfmt --check — lint + format (must be clean)
pnpm run format                 # oxlint --fix + oxfmt (applies safe fixes + formatting)
pnpm run dupes                  # cpd (.jscpd.json) over our TS/JS/C/Zig source (no tests/vendor/docs/site/transpiler/compiler-zig): fails on any clone not in .jscpd-baseline.json
node scripts/check-js-sources.ts # tracked js/mjs/cjs must be the Task 6.15 exempt set (part of `ci`)
pnpm run dupes:baseline         # rewrite .jscpd-baseline.json — only to SHRINK it after removing clones
pnpm run schema:config          # regenerate packages/compiler/schema/stator.config.schema.json after a config key changes
pnpm run docs:node              # regenerate docs/NODE.md (Node API coverage, % per module and member)
pnpm run test:node-coverage     # fail when docs/NODE.md is stale (part of `ci`)
pnpm run test                   # unit tests (vitest) — the default; use this for the gate
pnpm run test:impact            # only the tests (every harness) your diff reaches, from the impact map; falls back to everything, saying why — iteration, never the gate
pnpm run test:impact:record     # full instrumented run at a clean HEAD → .cache/impact/impact-map.json (never committed)
pnpm run test:coverage          # same under c8 + packages/compiler/src coverage table; writes coverage/lcov.info — ONLY when the coverage table is the question (it costs ~4x wall time)
pnpm run test:subset            # decision tests → verdict matrix
pnpm run test:golden            # compile + run vs Node, byte-for-byte (the fixtures plus every bench program, `--filter=/bench/`)
pnpm run test:typediff          # Stator Transpiler's type of every expression vs the `typescript` checker, ratcheted; STATOR_TRANSPILER picks the binary (plan/T41; not part of `ci`)
pnpm run test:zigdiff           # each Zig compiler stage vs this compiler, over subset + golden; STATOR_ZIG picks the binary (plan/T41; not part of `ci`, CI job `zig suites`)
pnpm run test:selfhost          # Stator explains (and builds) its own packages; ratcheted per-code counts; record changes with --update
pnpm run test:runtime           # the runtime's own print corpus vs Node, byte-for-byte
pnpm run test:asan              # golden fixtures with runtime + generated C under ASan/UBSan
pnpm run test:leak              # allocation, FFI-string, computed-key and garbage-cycle loops; RSS must plateau
pnpm run test:builtins          # the builtins coverage dashboard against the golden fixtures (part of `ci`)
pnpm run test:ffi               # the FFI harness: real builds compared with Node byte-for-byte (not part of `ci`; CI job `ffi`, `moon run tests:ci`)
pnpm run test262                # Test262 slice against packages/tests/test262/pin.json (not part of `ci`; CI runs it in 8 shards); `test262:fetch` fetches the corpus
pnpm run zig-core:test          # the Zig compiler's own tests (packages/compiler-zig; not part of `ci`, CI job `zig suites`)
pnpm run interp:test            # the engine's Zig tests, interpreter and JIT (packages/engine; not part of `ci`, CI job `zig suites`)
pnpm run engine:test            # engine script corpus in both modes vs Node, plus the CLI contract (packages/tests/engine; not part of `ci`, runs in nightly.yml)
pnpm run engine:bench           # Node (V8) vs `stator-engine` jit on the bench programs (docs/ENGINE.md §4; not part of `ci`)
pnpm run engine:bench:zig       # the bench/ programs inside one engine process, no start-up (docs/ENGINE.md §4; not part of `ci`)
pnpm run engine:bench:quickjs   # the same input in the interpreter, QuickJS and optionally PrimJS, Node as the oracle (not part of `ci`)
pnpm run test262:interp-parse   # Test262 language/ through the interpreter's parse entry, ratcheted (not part of `ci`)
pnpm run test262:interp-exec    # compiles test262/host.ts, then runs Test262 language/ through it in the interpreter, ratcheted; needs `pnpm run runtime` (not part of `ci`)
pnpm run test:node-suite        # Node's own tests (packages/tests/node-suite/pin.json) through vitest, ratcheted (not part of `ci`)
pnpm run differential           # fuzzer vs Node (failures land in packages/tests/differential/failures/)
pnpm run bench:record           # time every bench program in both modes, fail a geomean or per-program regression; refresh packages/tests/bench/baseline.json (valid for this machine only)
pnpm run bench:memory           # peak RSS, wall time and binary size vs other JS/TS-to-binary compilers (packages/tests/bench/memory)
pnpm run bench:profile          # CPU profiles of the bench programs with samply (packages/tests/bench/profile)
pnpm run runtime                # build libjsrt.a (clang, -Wall -Wextra -Werror; wraps the just recipe), then libjsrt_std.a, then libjsrt_interp.a
pnpm run vendor:update          # re-fetch a packages/runtime/vendor library at its recorded ref (`--check` verifies the manifest offline)
pnpm run build                  # tsc → packages/compiler/dist (the published `stator` bin); dev never needs it
just -f packages/runtime/justfile -d packages/runtime runtime       # the recipe directly
just -f packages/runtime/justfile -d packages/runtime runtime-asan  # ASan/UBSan runtime build
just -f packages/runtime/justfile -d packages/runtime runtime-intl  # ICU feature build (off by default)
just -f packages/std/justfile -d packages/std std                  # the std/* backings → libjsrt_std.a (Zig, ReleaseSafe)
just -f packages/engine/justfile -d packages/engine interp         # the engine → libjsrt_interp.a and stator-engine
pnpm run test:intl              # the intl_* golden fixtures against that build (not part of `ci`)
pnpm run ci                     # the serial gate: check-node, check-js-sources, typecheck, lint, dupes, runtime, test, test:runtime, test:subset, test:golden, test:selfhost, test:builtins, test:node-coverage, test:leak, test:asan — run before claiming any task done
moon run tests:ci               # the same gate plus test:ffi through moon (dependency graph + caching)
mise x -- jactionlint           # lint workflows, composite actions, dependabot.yml (CI: `static analysis`; not part of `ci`)
mise x -- jactionlint --baseline-write  # refresh .github/jactionlint-baseline.json after fixing findings
mise x -- hk install --mise     # install the pre-push hook (hk.pkl runs jactionlint) once per clone
node packages/compiler/src/cli/main.ts build file.ts -o app [--mode=ts|js] [--node] [--emit=c] [--keep-c]
node packages/compiler/src/cli/main.ts explain file.ts --json   # per-construct verdicts (decision tests use this)
node packages/compiler/src/cli/main.ts build                   # entry, -o, mode, … from ./stator.config.json (docs/CONFIG.md); flags override it
```

The monorepo (plan-notes 204): `packages/{compiler,node,std,tests,vite-stator}` and `examples/vite`
are the pnpm workspace; moon orchestrates those packages plus `runtime` and `engine`, which have no
`package.json`. `pnpm run ci` stays the serial gate; `moon run tests:ci` runs the same commands (and
`test:ffi`) as a cached dependency graph. moon tasks call the underlying tools directly (not `pnpm`),
because mise's `pnpm` is unusable from a raw child process on this machine — plan-notes 204.

## Implementation standards — TypeScript (`src/`)

- `tsconfig.json` is locked (full flag list in plan §4 Task 1.0): `strict` + `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, `isolatedModules`, `erasableSyntaxOnly`, NodeNext modules.
- oxlint (`.oxlintrc.json`, type-aware through `oxlint-tsgolint`) enforces: no `any`, no non-null assertions, exhaustive switches, type-only imports. Model discriminated unions and switch exhaustively — this is a compiler; unhandled cases are bugs.
- Runtime dependency budget: **`typescript` only**, plus the owner-directed CLI/observability set recorded in `plan-notes.md` 187 (ink, react, dotenv, `@opentelemetry/*` behind `STATOR_OTEL`; execa is dev-only), and `typebox` + `jsonc-parser` for `stator.config.json`, confined to `src/cli/config.ts` (plan-notes 303). This set may not leak below `src/cli/` (except `src/support/telemetry.ts`, which is the pipeline's only OTel seam). New dependencies (even dev) need a `plan-notes.md` entry saying what a few lines couldn't do.
- User-facing failures are diagnostics (stable `STA` code + span + mode), never thrown stack traces. A thrown exception reaching the CLI is a compiler bug (`STA4xxx`).
- **Every new CLI flag lands with its config key** in `src/cli/config.ts` and a regenerated schema (`pnpm run schema:config`) in the same change, plus its row in `docs/CONFIG.md`. Only `--config`, `--no-config`, `--help` and `--version` have no key (plan.md §9 Task 6.18).
- `ts.Type` never leaks past `src/frontend/` — everything downstream speaks HType.
- Comments state invariants the code can't (`// pops must mirror frame pushes, incl. landing pads`), not narration.

## Implementation standards — C runtime (`runtime/`)

- C11, `clang -Wall -Wextra -Werror`; ASan/UBSan job in CI is mandatory and blocking. The full flag set is the rule for code we WRITE (`runtime/src/`); `runtime/vendor/` compiles with `-Wall` alone, because upstream source is not ours to fix and a warning flag is not a correctness flag (plan-notes 101). ASan/UBSan cover both.
- T9.1 (plan-notes 238) landed the memory core in Zig (`runtime/src/*.zig`): the GC glue, the growable buffers, the shape table and the allocation helpers. It compiles against the C headers through `zig translate-c` (`src/jsrt_c.h`, the justfile) rather than mirroring any layout, exports only the C ABI declared in `jsrt.h`, `jsrt_value.h` and `src/jsrt_mem.h`, and passes `zig fmt --check`. Zig has no warnings, only errors; the ASan flavor builds it `ReleaseSafe`, so its safety checks stand in for the sanitizers it cannot take. Do not invent a second memory core. Since plan-notes 289, new memory-managing or cross-platform runtime code is Zig too (golden rule 9); existing C is ported only by a card.
- All value access goes through `jsrt_value.h` accessors; no hand-rolled bit twiddling outside it.
- GC rooting discipline: every generated function opens `JSRT_FRAME(n)`; locals via `JSRT_LOCAL`; frames pop on **every** exit path including landing pads. The runtime may assume it; codegen must guarantee it.
- Generated C is never hand-edited — fix the emitter and re-emit.

## Testing rules

- **Decision tests** (`tests/subset/`): first-line directives `// @mode: ts|js`, `// @verdict: static|dynamic|error|not-yet`, `// @code: STAxxxx` (required for error/not-yet). Pre-implementation tests carry `// @expected-fail: true`; the runner reports (never hides) that count; removing the marker happens in the same commit that makes the test pass.
- **Golden tests** (`tests/golden/`): stdout must match the pinned Node **byte-for-byte** — including number formatting (Ryū shortest-round-trip). Never loosen a comparison to make a test pass; a mismatch is a semantics bug. A fixture named `node_*` builds with `--node`, so its `node:*` imports resolve to `packages/node`.
- Every new language construct lands with: decision test(s) for both modes + at least one golden test + HIR-verifier-clean build. Non-trivial runtime code lands with a unit test.
- Differential ground truth is the pinned Node in `.node-version` — that Node, and only that Node.
- **Unit-test default is plain `test`.** Run `pnpm run test`, not `pnpm run test:coverage`, unless the coverage table itself is what you need — coverage is measured in CI (the stage-1 `frontend (linux/x64)` job, id `frontend-coverage`, owns the lcov artifact; Windows and macOS jobs never collect coverage), not on every local run.
- **`test:impact` is for iteration only.** It selects from a per-test coverage map (`pnpm run test:impact:record`, plan.md §9 Task 6.17): the functions each test executed, the data files it read, and the runtime sources its binaries linked. It prints what it chose and why, and falls back to the full run when the map cannot be trusted (none, another Node or platform, a commit that is not an ancestor, a dirty recording). Plain `test` and `pnpm run ci` stay the test gate; claiming a code change done also requires the benchmark gate (golden rule 12).

## Diagnostics conventions

`STA0xxx` CLI/config/toolchain · `STA10xx`/`STA11xx` mode & subset violations (**never** class — by design, e.g. `STA1001` any-in-ts-mode, `STA1101` eval-in-ts-mode) · `STA12xx` **not-yet** class (message names the delivering phase) · `STA2xxx` lowering/boundary — mostly compile-time, but `STA2001` (boundary check failed) is the one diagnostic the *emitted program* raises at runtime · `STA3xxx` module graph (`STA3001` import cycle) · `STA4xxx` internal error (always a bug). Full table: `docs/DIAGNOSTICS.md`, which is the sole allocator — never allocate a code anywhere else, and never reuse, renumber, or revive a retired one. Tests reference codes, not message text.

## Workflow

1. Find the first open task in `plan/` (no `done.md`, no other agent in `agent`) in `plan.md`'s order (phases in order, tasks in order). That's the current task, unless the human directs otherwise. A folder with `done.md` is closed; don't redo it. Claim it (golden rule 1) before you start.
2. Before coding, read the docs the task references (`docs/VALUE.md`, `docs/NUMERIC.md`, …). If the task leaves you guessing, that's a plan bug — fix its `task.md` (or `plan.md`) via `plan-notes.md`, don't invent conventions in code.
3. Implement with tests (see Testing rules). Run `pnpm run ci` and the benchmark gate (golden rule 12) locally. If the change affects behavior, CLI, subset, diagnostics, toolchain, architecture, or examples, update the matching docs in this same change (golden rule 8).
4. Write the finished task's `plan/<id>/done.md` (golden rule 1).
5. Report: what changed, the Check command + its output, any `plan-notes.md` entries added.
6. Commit style: short imperative subject naming the task (`phase2: emit JSRT_FRAME prologue (task 2.4)`); one task per commit where practical; no agent attribution (golden rule 7).

## Don'ts

- Don't self-approve the Phase-0 gate; don't skip a phase's entry Check.
- Don't add dependencies, weaken compiler options, or disable lint rules to get unstuck.
- Don't hand-edit generated C or `runtime/vendor/` (vendored patches only via `plan-notes.md`).
- Don't quote competitor benchmark numbers as measurements — measure locally, record version/flags/hardware.
- Don't "fix" a golden-test mismatch by changing the expected output without proving Node produces it.
- Don't let mode logic leak below the frontend gate — if a pass or the emitter needs to know the mode, the design is wrong (plan §0.8).
- Don't duplicate code or logic — find the existing helper and reuse it, or extract one shared helper at the responsible layer. `pnpm run dupes` fails on any clone not already in `.jscpd-baseline.json` (golden rule 10); a clone you write today is a CI failure today.
- Don't draw the compiler pipeline in Mermaid or a new ASCII sketch — D2 in `docs/architecture/` is the diagram language.
- Don't ship a behavior/CLI/subset/diagnostics/architecture change without updating the matching docs in the same change (golden rule 8).

## Parent rules and config files

If a directory above this repository contains an `AGENTS.md` or `CLAUDE.md`, follow it too. If it conflicts with this file, ask the creator.

**Config files.** A config file this project owns has a schema generated from its types (Rust: `schemars`), committed and checked by a drift test, and one module owns all config loading, validation and editing. A config file another program owns (an agent host's or an editor's) gets no schema from us: check only our own entry in it and leave the rest byte-for-byte, comments included.

## CI workflows

`.github/workflows/*.yml` are generated from the CUE package in `ci/cue`, which takes the shared
rules from [pyrlyn/ci](https://github.com/pyrlyn/ci). Edit the CUE, never the YAML:

```bash
bash ci/cue/gen.sh         # write the workflows
bash ci/cue/gen.sh check   # fail when they differ
bash ci/cue/gen.sh update  # take the newest pyrlyn/ci, then write them
```
