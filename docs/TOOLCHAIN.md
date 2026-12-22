---
title: "TOOLCHAIN.md"
tags:
  - stator
  - reference
---

# TOOLCHAIN.md

The pinned toolchain (plan.md §4 Task 1.0 step 2). Differential ground truth is the Node in
`.node-version` — **that Node and only that Node**. Record any change here in the same commit
that changes the pin, and note the reason in `plan-notes.md`.

## Pinned

| Tool                      | Pin                | Where pinned                                                                                                                                                                                                                     |
| ------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node                      | `26.7.0`           | `.node-version` and `mise.toml` (`scripts/check-node.ts` fails when they differ or when bare `node` is another version); `engines.node` in `package.json` is only a `>= 24` floor                                                                                                                                                                          |
| TypeScript                | `6.0.3` (exact)    | `dependencies` in `packages/compiler/package.json`                                                                                                                                                                               |
| TypeBox (`typebox`)       | `1.4.7`  (exact)   | `dependencies` in `packages/compiler/package.json`. `stator.config.json`: the schema, its `Config` type and validation from one source; `src/cli/config.ts` only (plan-notes 303)                                                |
| jsonc-parser              | `3.3.1` (exact)    | `dependencies` in `packages/compiler/package.json`. Locates a `stator.config.json` syntax error (line, column) in strict mode; `src/cli/config.ts` only (plan-notes 303)                                                         |
| `@types/node`             | `26.6.6` (exact)   | `devDependencies`                                                                                                                                                                                                                |
| oxlint                    | `1.94.0` (exact)   | `devDependencies`                                                                                                                                                                                                                |
| oxlint-tsgolint           | `7.0.2008` (exact) | `devDependencies`. The type-aware backend `oxlint --type-aware` runs through (plan-notes 224).                                                                                                                                   |
| oxfmt                     | `0.79.0` (exact)   | `devDependencies`                                                                                                                                                                                                                |
| cpd (copy/paste detector) | `5.4.3` (exact)    | `devDependencies`. The Rust engine of jscpd. `.jscpd.json`: our TypeScript, JavaScript, C and Zig source only (tests, vendor, docs, `site/`, Stator Transpiler and the Zig compiler excluded), identifier-insensitive, AI reporter; fails on any clone not in `.jscpd-baseline.json` (AGENTS.md golden rule 10) |
| vitest                    | `5.1.1` (exact)    | `devDependencies` (root + `packages/tests`). Unit-test runner (plan-notes 285); `test:impact` picks its files from the impact map (plan-notes 293).                                                                                                  |
| c8                        | `12.0.0` (exact)   | `devDependencies`. `test:coverage`: V8 coverage across vitest workers and every CLI subprocess (plan-notes 285).                                                                                                                 |
| vite                      | `8.4.1` (exact)    | `peerDependencies` (`^8.3.2`) and `devDependencies` of `packages/vite-stator`; `devDependencies` of `examples/vite`. The default bundler adapter and the `stator()` plugin (T12.2, plan-notes 321). Bumped 8.3.1 → 8.3.2 with the creator's permission; the devDependency has moved by patch bumps since (#141), then 8.3.8 → 8.4.1 (#369, plan-notes 415). The adapter coerces a null source-map source to `""`. |
| vite-stator               | workspace          | `devDependencies` (root, `workspace:*`), so `--bundler=vite`, the default, resolves it. Never a dependency of `packages/compiler` (plan §0.9) |
| pnpm                      | `12.15.0`          | `packageManager` in root `package.json`, `pnpm` in `mise.toml`                                                                                                                                                               |
| LLVM                      | `21.1.8`           | `mise.toml` (`conda:llvm` + `conda:clang`, Unix). statorc's default C compiler, which `packages/compiler/src/cli/build.ts` resolves with `mise which clang --tool conda:clang@21.1.8` (`PINNED_CLANG_TOOL` in `cli/cc.ts`, unit-tested against this pin); the justfiles' default is the `clang` on PATH, which `mise exec`/`mise activate` and CI's `.github/actions/clang` make the same one (plan-notes 410). Conda prebuilts — the asdf llvm plugin compiles from source and is not the pin. |
| just                      | `1.59.0`           | `mise.toml`. The runtime build (`just -f packages/runtime/justfile -d packages/runtime runtime`, `runtime-asan`, `runtime-intl`), and the `std` and `interp` recipes of `packages/std` and `packages/engine`.                                                                                                |
| Zig                       | `0.17.1`           | `mise.toml` (`zig`, Unix). The memory-core objects in `libjsrt.a` (plan-notes 238, T9.1) the `std/*` backings in `libjsrt_std.a` (T11.2) and the engine in `libjsrt_interp.a` (plan/T67). Stator Transpiler (`packages/transpiler`), which `pnpm run typecheck` builds and runs (plan/T65). CI install via `mlugg/setup-zig@v2` in `.github/actions/setup`, Windows included, because every frontend leg runs `typecheck`. |

`pnpm run typecheck` is `scripts/typecheck.ts`: it builds Stator Transpiler with `zig build
-Doptimize=ReleaseSafe` in `packages/transpiler` (cached; the first build fetches its Zig
dependencies) and runs `stator-transpiler check -p <project>/tsconfig.json` on `packages/compiler`,
`tests`, `std`, `node` and `vite-stator`. Any error, or a run that ends without a verdict, fails
it. `STATOR_TRANSPILER` names a prebuilt binary instead; `node scripts/typecheck.ts packages/node` checks
one project, which is what each moon `typecheck` task runs. `tsc` is left for `pnpm run build`,
and the compiler keeps the `typescript` API until plan/T41 replaces it.

Dev runs the compiler's TypeScript sources directly (`node packages/compiler/src/cli/main.ts`) via
native type stripping — there is no build step in development, which is why `engines` floors Node at
24. `pnpm run ci` and every suite that diffs against Node need exactly the version in `.node-version`.

TypeScript is deliberately **not** on `latest`: `latest` is now 7.x (the Go port / tsgo), whose
public compiler API plan.md §0.3 rules out. `6.0.3` is the newest stable 6.x. Re-evaluate
quarterly and record the outcome in `plan-notes.md`.

Dependabot (`.github/dependabot.yml`, plan-notes 212) proposes weekly bumps for the npm trees (the
root and `site/`) and the GitHub Actions, and Renovate (`renovate.json`) bumps the `mise.toml` pins.
Neither keeps the rule above by itself: a PR that moves a row of this table needs that row (and the
one in `toolchain.md`) updated before merge. Dependabot never proposes a TypeScript or `@types/node`
major.

## Site (`site/`)

The landing page is its own Astro project with its own lockfile (`site/pnpm-lock.yaml`), built and
checked by `.github/workflows/pages.yml`, never by `pnpm run ci`. That workflow publishes only when
the repository has a GitHub Pages site; otherwise it still builds and checks, and skips the deploy.

| Package                     | Pin                | Where pinned                                                                                                                                         |
| --------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| astro                       | `^7.4.13`          | `dependencies` in `site/package.json`. The static site build and its `<meta>` CSP (`security.csp`)                                                   |
| `@fontsource/ibm-plex-sans` | `5.3.0` (exact)    | `dependencies` in `site/package.json`. Self-hosted IBM Plex Sans (OFL-1.1), so a visit requests nothing from a third party (Task 6.26, plan-notes 336) |
| `@fontsource/ibm-plex-mono` | `5.3.0` (exact)    | `dependencies` in `site/package.json`. Self-hosted IBM Plex Mono, as above                                                                           |
| playwright-core             | `1.65.1` (exact)   | `devDependencies` in `site/package.json`. `pnpm run check:browser` drives the installed Chrome over `dist/`; downloads no browser (plan-notes 336)   |

## Verified development host

The host this bootstrap was verified on (a data point, not a requirement):

```
node    v26.7.0
clang   Apple clang version 21.0.0 (clang-2100.1.1.101), arm64-apple-darwin25.5.0
just    1.59.0
git     2.50.1 (Apple Git-155)
os      Darwin 25.5.0 arm64
```

CI runs Linux (x64 `ubuntu-26.04`, arm64 `ubuntu-24.04-arm`), macOS (arm64, `macos-26`) and, for the TypeScript half, Windows (x64 `windows-2025`, arm64 `windows-11-arm`).

## Install surfaces (not registry-published)

Stator ships several installable artifacts; nothing in this repository publishes them to npm or
GitHub Releases yet. The table below is the supported contract for what each surface contains and
which host must build it.

| Surface | Artifact | Host prerequisites | Verified platforms |
| --- | --- | --- | --- |
| AOT CLI and library (`statorc`) | `npm pack` tarball of `packages/compiler` after `pnpm run build` and a `pnpm run runtime` build; bundles `runtime/`, `std/`, and `node/` beside `dist/` | Node `>=24` (exact pin in `.node-version` for CI), LLVM clang `21.1.8`, `just`, and the built `libjsrt.a` / `libjsrt_std.a` archives staged into the tarball | Linux x64/arm64 and macOS arm64 CI (`compile jobs smoke` runs `pnpm run test:pack` after the runtime build). Windows can use the TypeScript compiler half only; a prebuilt native runtime for Windows is **not** claimed until independently verified. |
| TS→JS checker (`stator-transpiler`) | `zig build` in `packages/transpiler` → `zig-out/bin/stator-transpiler` | Zig `0.17.1` (Unix); `typescript` `lib.*.d.ts` from the devDependency pin or `STATOR_TRANSPILER_LIB` | Built on every CI frontend leg via `pnpm run typecheck` |
| Phase-14 engine (`stator-engine`) | `just -f packages/engine/justfile interp` → `packages/engine/build/bin/stator-engine` and `libjsrt_interp.a` | Same clang/Zig pins as the runtime; requires `pnpm run runtime` first | `zig suites` and `pnpm run interp:test` on Linux CI |

Smoke test: `pnpm run test:pack` (after `pnpm run runtime`) packs `statorc`, installs the tarball in a
temporary project outside the workspace, runs `stator --help`, `import('statorc/api')`, and a small
`stator build`. The workspace keeps `statorc/api` on `./src/api.ts` for typecheck and vitest; the
pack step temporarily rewrites `exports` to `./dist/api.js` so the tarball matches a built install
without shipping `src/`. It writes `packages/tests/pack/last-smoke.json` (gitignored) with the
tarball path, host id, and any built Zig CLI help lines present locally.

Environment overrides for a packed `statorc` install match development: `STATOR_RUNTIME_ROOT`,
`STATOR_STD_ROOT`, and `STATOR_NODE_ROOT` replace the bundled copies when set.

## Commands

```
pnpm install --frozen-lockfile   # install exactly the pinned tree
pnpm --dir site install --frozen-lockfile
pnpm run ci                      # check-node -> check-js-sources -> typecheck -> lint -> dupes -> runtime -> unit -> runtime corpus -> subset -> golden -> selfhost -> builtins -> node-coverage -> leak -> asan
pnpm run test                    # unit tests via vitest (the default; coverage is on-demand, not per-run)
pnpm run test:impact             # only the tests your diff reaches, every harness (plan.md §9 Task 6.17); prints its reasons, falls back to the full run
pnpm run test:impact:record      # record that map: a full instrumented run at a clean HEAD → .cache/impact/impact-map.json
# CI handoff (Task 6.17 step 4): `impact map` on `main` (and nightly) records and publishes the
# map as an artifact + cache entry `impact-map-<sha>`; `impact select` on pull requests restores
# the newest `main` map and runs `test:impact`. Neither job is a required check — `test` and
# `pnpm run ci` stay the gate.
pnpm run test:coverage           # unit tests + src/ coverage table; writes coverage/lcov.info (only when the table is the question — ~4x wall time)
pnpm run test:subset             # feature × mode decision matrix
pnpm run test:golden             # compile + run vs the pinned Node, byte-for-byte
pnpm run test:selfhost           # Stator explains (and builds) its own packages; per-code counts may only shrink
pnpm run test262                 # Test262 slice against the pin in tests/test262/pin.json
pnpm run test:node-suite         # Node's own test/parallel slice (tests/node-suite/pin.json) through vitest
pnpm run differential            # fuzzer vs Node (failures land in packages/tests/differential/failures/)
pnpm run bench:record            # time every bench program in both modes; fails a geomean or per-program regression; refresh packages/tests/bench/baseline.json (this machine only)
pnpm run test:pack               # pack and smoke-install the statorc tarball outside the workspace (requires runtime build; see Install surfaces)
just -f packages/runtime/justfile -d packages/runtime runtime          # packages/runtime/build/libjsrt.a          (clang -O2, -Werror; thin LTO where the linker allows)
just -f packages/runtime/justfile -d packages/runtime runtime-asan     # packages/runtime/build-asan/libjsrt.a     (-fsanitize=address,undefined -O1 -g)
just -f packages/runtime/justfile -d packages/runtime runtime-intl     # packages/runtime/build-intl/libjsrt.a     (ICU feature build)
just -f packages/runtime/justfile -d packages/runtime runtime-test     # print corpus vs Node, then tests/roots.c
just -f packages/runtime/justfile -d packages/runtime runtime-clean
just -f packages/std/justfile -d packages/std std                    # packages/std/build/libjsrt_std.a        (zig -O ReleaseSafe; `pnpm run runtime` builds it too)
node packages/compiler/src/cli/main.ts build file.ts -o app [--mode=ts|js]
node packages/compiler/src/cli/main.ts explain file.ts --json
```

Release and sanitized runtime archives build into **separate** directories (`packages/runtime/build/` and
`build-asan/`) so a sanitized archive can never be linked into a release binary by accident.

Release links dead-strip (Task 3.12): builtins live in `libjsrt.a` compiled with
`-ffunction-sections -fdata-sections`, and the final link passes `-Wl,-dead_strip` (Mach-O) or
`-Wl,--gc-sections` (ELF), so a builtin the program never references is not in the binary —
function granularity, not the archive's .o granularity. Sanitized builds skip the stripping:
ASan's global-registration sections are exactly what `--gc-sections` is documented to drop.

Release archives are thin-LTO bitcode where the toolchain can link one (plan-notes 162): `just -f packages/runtime/justfile -d packages/runtime runtime` probes `-flto=thin` through `$CC`/`$AR` and records the flag in `packages/runtime/build/link-flags.txt`, so
the CLI's single clang call compiles the generated C to bitcode too and the runtime's accessors and
builtins inline across the archive boundary. ld64 and lld read bitcode archives; GNU ld needs the
LLVMgold plugin, and without it the probe fails and the archive is plain objects, reported on the
recipe's status line. Sanitized builds never use LTO. A probe result that differs
from the last build rebuilds every object (`packages/runtime/build*/cflags.txt`).

## CI stages (`.github/workflows/ci.yml`)

CI runs in two stages (plan-notes 292):

1. **Stage 1, Linux only:** `static analysis` (typecheck, `lint` = oxlint `--deny-warnings` + oxfmt
   check, `dupes`, `scripts/check-js-sources.ts`, then jactionlint over the workflows against
   `.github/jactionlint-baseline.json`, which is empty; the job installs the version `mise.toml` pins) and `frontend (linux/x64)` (subset tests, runtime archive, unit tests **with
   coverage**; uploads the `coverage-lcov` artifact). This is the only job that collects coverage.
2. **Stage 2, Windows and macOS:** `frontend-desktop` (macOS and Windows, plain `pnpm run test`),
   plus the `-macos` twins of `runtime`, `asan`, `intl` and `ffi`. Each has
   `needs: [static, frontend-coverage]`, so none starts unless every stage-1 job passed.

Other Linux jobs (`test262` in 8 shards plus its report job, `zig suites`, Linux arm64 `frontend`,
Linux `runtime`/`asan`/`intl`/`ffi`, `impact map` and `impact select`, and the non-required
`compile jobs smoke` and `gcc goldens`) belong to neither stage and run ungated, in parallel with
stage 1. `zig suites` runs `zig-core:test` and `interp:test`, builds `statorc-zig` and runs
`test:zigdiff`. `revert-on-failure` reverts a push to `main` whose run failed. `gcc goldens` builds the runtime and runs `test:golden` with `CC=gcc`
(plan/T35, "C compiler" below). Every other job that builds or links C, Test262 included, first
runs `.github/actions/clang`, so statorc's default and the justfiles' `clang` are mise's pinned
LLVM 21.1.8 on Linux and macOS (plan-notes 410). Test commands in `ci.yml` and `nightly.yml` always
run: the workflow does not read `SKIP_CI_TESTS` (issue #358, plan-notes 416). A green job is a job
whose tests ran. `MACOS_CI_DISABLED` still omits the macOS jobs rather than reporting them skipped.

**Required to merge into `main`** (the `protect-main` ruleset; cloud-review T21, plan-notes 370):
`static analysis`, `frontend (linux/x64)`, `frontend (windows/x64)` and
`frontend (windows/arm64)`. That set is the **fast merge gate** (stage 1 plus Windows compilers).
It does not wait for runtime goldens, Zig suites, Test262, ASan, intl, or ffi — those jobs still
run in parallel on every pull request and on `main`.

**Full correctness** is the `correctness gate` job: it succeeds only when every job in the list
`scripts/ci-correctness-gate.ts` shares with `revert-on-failure` actually ran and passed
(Test262 shards and report, static, both frontend stages, Linux and macOS runtime/asan/intl/ffi,
and `zig suites`). Skipped or cancelled jobs fail the gate (macOS twins are omitted when
`MACOS_CI_DISABLED=true`, same as today). The job writes commit SHA and status to the run
summary. It is not yet a required ruleset context; add `correctness gate` to `protect-main` when
release merges must prove the full matrix executed (issue #358).

The macOS frontend legs are not on the merge gate: under `MACOS_CI_DISABLED=true` the matrix
drops them entirely rather than reporting `skipped`, so a required macOS context would block every
PR with a check that never appears. Admin can still bypass on a PR; an ordinary merge cannot.
The ruleset is GitHub state only — nothing in-tree re-applies it (the `repo-settings` caller never
had `REPO_ADMIN_TOKEN`, plan-notes 370).

## Compile-time opt level (`STATOR_OPT` / `--opt`)

The final clang link of generated C defaults to `-O2` (non-asan). Override per build:

```
STATOR_OPT=0 node packages/compiler/src/cli/main.ts build file.ts -o app   # faster iterate
node packages/compiler/src/cli/main.ts build file.ts -o app --opt=3         # max clang opts
```

`--opt` wins over `STATOR_OPT` when both are set. A `STATOR_OPT` outside `0`–`3` is `STA0002`,
and the message names the environment variable, since no `--opt` is on the command line. ASan builds ignore this and keep `-O1 -g
-fsanitize=…`. The release runtime archive may already record `-flto=thin` in
`packages/runtime/build/link-flags.txt`; `extraLinkFlags()` picks that up so the generated C is
compiled as thin-LTO bitcode too when the archive was. Full PGO / a custom LLVM backend remains
§12 rung 6 and needs the Task 6.3 measurement gate before it is scheduled.

## Parallel clang (`STATOR_COMPILE_JOBS`)

How many processes compile the generated C. This is a host knob, not a config key and not a
flag: a project `.env` may not set it (it is a `STATOR_*` name outside the allowlist, so the
file's line is ignored and the real environment decides).

| Value | What a build does |
| --- | --- |
| unset or empty | the host's parallelism (`os.availableParallelism()`), but a small program stays one translation unit |
| `1` | one clang invocation, the same line `linkArguments` has always built. Emitted C is unchanged |
| `2` and up | file-scope functions are split into that many units, compiled together, then linked once |
| anything else | `STA0021` |

An explicit value above 1 splits as soon as the program has two functions. The unset
default splits only when the generated C has at least 8 functions and 40,000 characters:
below that, a second process costs more than it returns (plan-notes 374). `--emit=c` writes
the one canonical C either way. `--emit-header` and `--emit=lib` stay one object.

```
STATOR_COMPILE_JOBS=1 node packages/compiler/src/cli/main.ts build file.ts -o app
STATOR_COMPILE_JOBS=2 node packages/compiler/src/cli/main.ts build file.ts -o app
STATOR_COMPILE_TIMING=1 node packages/compiler/src/cli/main.ts build file.ts -o app
```

`STATOR_COMPILE_TIMING=1` prints one `stator: timing` line on stderr (span name to
milliseconds). It is also not a `.env` key.

## C compiler (`--cc` / `CC`)

`stator build` compiles and links the generated C with one C compiler, chosen once per build
(plan/T35, `packages/compiler/src/cli/cc.ts`). Highest first:

1. `--cc=<name|path>` on the command line;
2. `CC` from the real environment (an empty `CC` is unset; a project `.env` may not set it,
   below);
3. `"cc"` in `stator.config.json` (a value starting with `.` resolves against the file's
   directory; docs/CONFIG.md);
4. the default: the clang mise pins, LLVM 21.1.8 (`conda:clang` in `mise.toml`), found with
   `mise which clang --tool conda:clang@21.1.8` once per process — never whichever `clang` PATH
   finds first. When mise is not on PATH or that clang is not installed the build fails with
   `STA0022`, naming the fix (`mise install` in the Stator checkout, or another compiler through
   one of the three above); there is no fallback to another clang (plan-notes 410). On Windows,
   where `mise.toml` pins no clang, the default is the `clang` on PATH.

`CC` sits above the config file, the order every other setting follows (docs/CONFIG.md): whoever
runs the build overrides what the project file names (plan-notes 409). A config file can already make
the build run another program through `link` (`-B<dir>`), so `cc` widens nothing a project file
could not reach; `.env` stays excluded because it is read implicitly from the current directory.

**Detection.** Before the first compile, `<cc> --version` runs once and its banner picks the
family: `clang`, `apple-clang` or `gcc` (`zig cc` prints clang's banner and counts as clang). A
missing binary, a failing probe, or any other banner is `STA0022`, naming the value, where it came
from, and how to choose another. The chosen command, source and family are attributes of the
`link/cc` trace span.

**Flags per family.** Everything the build passes (`-std=c11`, `-O<n>`, `-g`,
`-fsanitize=address,undefined`, the section and dead-strip flags, `--link` values) all three
families take, with one exception refused by name (`STA0022`) instead of passed through: gcc and
`-flto=thin`, which a runtime archive built by clang with ThinLTO records in its
`link-flags.txt`, or which `--link`/`@statorLink` may ask for. Rebuild the runtime with the same
compiler (`CC=gcc pnpm run runtime`), or drop the flag.

```
node packages/compiler/src/cli/main.ts build file.ts -o app --cc=gcc   # this build only
CC=gcc pnpm run runtime                                                # runtime archives with gcc
CC=gcc pnpm run test:golden                                            # the goldens with gcc (CI: `gcc goldens`)
CC=/usr/bin/cc pnpm run test:golden                                    # macOS: Apple clang
```

To go back to the default, drop `--cc`, remove `"cc"` from the config and unset `CC`.

**Limitations.** Supported families are clang, Apple clang and gcc; anything else is refused, and
no compiler is bundled (no tcc). On macOS an ASan build (`STATOR_RUNTIME=asan`) defaults to
`/usr/bin/clang`, because conda clang 21.1.8's ASan runtime deadlocks at startup (on Linux the
pinned clang builds and runs ASan/UBSan itself; plan-notes 410); an explicit
choice is kept under ASan and prints one `stator: warning:` line saying so. The macOS stale-`ld`
retry (below) applies only to the default compiler, so a bare `cc` that PATH resolves to a conda
clang with a stale bundled `ld` fails to link on a newer Xcode; name `/usr/bin/cc` instead.
Windows is out of scope beyond its `clang` default.

**The runtime archives.** The justfiles default to `CC=clang` resolved through PATH, not through
`mise which`. Run them under `mise exec --` (or a shell with `mise activate`), as AGENTS.md's
commands do, so that `clang` is the pinned one statorc links with. CI installs it with
`.github/actions/clang` in every job that builds or links (mise.toml's `conda:clang` and
`conda:llvm`, cached by `jdx/mise-action` per OS, arch and `mise.toml`) and puts it first on PATH;
Linux jobs keep the distro `llvm` only for `llvm-symbolizer`, which the conda clang lacks there.

**Distro libraries on Linux.** The pinned clang compiles and links against its own sysroot, not
`/usr/include` and `/usr/lib/<triple>`, so a library from the distro (`apt install
libsqlite3-dev` for `-lsqlite3`) is not found by default. Set
`LIBRARY_PATH=/usr/lib/$(uname -m)-linux-gnu`: clang searches it after its sysroot, so libc still
comes from the sysroot and only the missing library from the distro. A `-L/usr/lib/<triple>` link
flag also finds it, but ahead of the sysroot, so the distro libc is linked instead. CI's
`.github/actions/clang` sets that `LIBRARY_PATH` on Linux (plan-notes 410). Headers are the same
story: `/usr/include` is not searched, so the `runtime-intl` recipe adds `-idirafter /usr/include`
on Linux for ICU's headers, after the sysroot's own.

## Environment variables and `.env`

`stator build` and `stator explain` read these from the environment:

| Variable | What it picks | May a project `.env` set it? |
| --- | --- | --- |
| `STATOR_OPT` | clang `-O` level (above) | yes |
| `STATOR_RUNTIME` | runtime flavor: `asan` or `intl` archive, and the builtins the gate admits | yes |
| `STATOR_OTEL` | turns tracing on (plan-notes 187) | yes |
| `CC` | the C compiler Stator runs, below `--cc` and above config `cc` (C compiler, above). Empty is unset | **no** |
| `STATOR_COMPILE_JOBS` | how many clang processes compile the generated C (plan.md §11b T10.3). `1` is one translation unit and one clang line; unset splits a large enough program across the host's cores; an explicit value above 1 splits whenever there are two functions. An invalid value is `STA0021` | **no** |
| `STATOR_COMPILE_TIMING` | set to anything to print one `stator: timing …` line of per-span wall times on stderr (T10.3's measurement; does not change the output) | **no** |
| `STATOR_RUNTIME_ROOT` (and `STATOR_STD_ROOT`, `STATOR_NODE_ROOT`) | where the runtime headers and archives live | **no** |
| `OTEL_*` (`OTEL_EXPORTER_OTLP_ENDPOINT`, `_HEADERS`, `OTEL_SERVICE_NAME`, …) | where trace data goes | **no** |

The parallel path is smoke-tested in CI (`compile jobs smoke`, plan.md §11b T10.3 step 5): one
non-required job builds the multi-module `tests/golden/ts/modules` fixture and runs
`packages/tests/unit/compile-jobs.test.ts` with `STATOR_COMPILE_JOBS=2`, so a shared-state race
in the partition/compile/link path fails that job. Default CI stays serial for log readability.

The CLI reads `./.env` from the **current directory**, which is the project being compiled and
may be a repository someone else wrote. So the file may set only the three build options above.
The programs Stator runs and the place its telemetry goes come from the real environment, never
from the input tree (plan.md §9 Task 6.21, QA audit F4). A real variable always wins over the
file. When the file applies a key, or holds `CC`, `STATOR_*` or `OTEL_*` keys it may not set, one
stderr line says so: `stator: .env: applied STATOR_RUNTIME; ignored CC (only STATOR_OPT,
STATOR_RUNTIME, STATOR_OTEL may come from .env)`. Other keys in the file are not read.

The runtime flavor and root are resolved once per `build()` call, after `.env` is applied, and
the gate and the link use that one value: `STATOR_RUNTIME=intl` in `.env` either links the ICU
archive or fails with `STA0011` when it is not built, exactly as the real variable does (QA audit
F3). A C compiler that exits 0 without writing its output is `STA0009`, not a successful build.

## Native libraries

None of these come from the npm tree. Vendored sources live in the repo and build with the runtime;
system libraries are discovered at runtime-build time and recorded in `packages/runtime/build*/link-flags.txt`, which
`packages/compiler/src/cli/build.ts` reads back — so the emitted program links exactly what the archive it links was
compiled against (plan-notes 106).

| Library                                              | Kind                            | Required                     | For                                                                                                                | Discovery / install                                                                        |
| ---------------------------------------------------- | ------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| QuickJS-NG `libregexp` (+ `libunicode`, `cutils.h`)  | vendored, MIT                   | yes                          | the RegExp engine (golden rule 5)                                                                                  | `packages/runtime/vendor/quickjs-ng/` — provenance in its `VENDOR.md`                      |
| fdlibm (V8 `ieee754.cc`, mechanically ported to C11) | vendored, fdlibm + BSD-3-Clause | yes                          | `Math.sin` and 19 siblings, bit-identical to the pinned Node's                                                     | `packages/runtime/vendor/fdlibm/` — provenance in its `VENDOR.md`                          |
| Ryū (`d2s`)                                          | vendored, Apache-2.0 OR Boost-1.0 | yes                        | shortest round-trip digits for `Number::toString` (golden rule 5; docs/VALUE.md §3.1)                              | `packages/runtime/vendor/ryu/` — provenance in its `VENDOR.md`                            |
| libm (`-lm`)                                         | system                          | yes                          | `floor`/`trunc`/`sqrt`/`fmod` — ToInt32, array indexing, the print path                                            | part of libSystem on macOS (the flag is a no-op there), separate on glibc (plan-notes 122) |
| pyrlyn/zgc (`zgc`)                                  | Zig package, Apache-2.0                | yes                          | the collector (`docs/VALUE.md` §4.12, plan/T66)                                                                    | `packages/runtime/build.zig.zon` pins `955f9f8`; the justfile fetches it into `packages/runtime/zig-pkg/` |
| ICU (`icu-uc`, `icu-i18n`)                           | system                          | optional, feature build only | `Intl` — `just -f packages/runtime/justfile -d packages/runtime runtime-intl`, into `packages/runtime/build-intl/` | `pkg-config`; macOS `brew install icu4c`, Debian `apt install libicu-dev`                  |

The default archive is byte-identical whether or not ICU is installed on the host — that is why
Intl is a separate object directory rather than a flag on the default build.

Vendored code compiles with `-Wall` alone rather than the runtime's `-Wall -Wextra -Werror`
(plan-notes 101) and is never hand-edited. A version bump is `pnpm run vendor:update <name> [ref]`
(`packages/runtime/vendor/update.ts`): it refetches the manifest's files at that ref — re-running `port.ts`
over upstream's `ieee754.cc` for fdlibm — and prints the provenance rows for the directory's
`VENDOR.md`. `--check` validates the manifests offline. Re-vendoring at the pinned ref reproduces
the tree byte-for-byte, so `git status` after a run is the diff the bump actually introduces.

## Native tools

Beyond Node/pnpm (pinned above), the build shells out to:

| Tool            | Used by                                                              | For                                                      |
| --------------- | -------------------------------------------------------------------- | -------------------------------------------------------- |
| `clang` (`$CC`) | justfile, `packages/compiler/src/cli/build.ts`, `src/cli/library.ts` | the runtime, the emitted C, the final link, and the `--emit=lib` prelink (`cc -r`) |
| `ar` (`$AR`)    | justfiles, `packages/compiler/src/cli/library.ts`                    | archiving `libjsrt.a` and `libjsrt_std.a`; the `--emit=lib` archive (`ar rcsD` on ELF, `ZERO_AR_DATE=1 ar rcs` with Apple's `ar`, so it is byte-reproducible; plan.md §10 Task 7.4). Missing or failing under `--emit=lib`: `STA0020` |
| `objcopy` (`$OBJCOPY`) | `packages/compiler/src/cli/library.ts`, ELF only               | `--emit=lib`: `--keep-global-symbols` makes the private runtime's symbols local (GNU binutils or `llvm-objcopy`; macOS needs none, its linker localizes). Missing or failing: `STA0020` |
| `pkg-config` (consumer side) | a C build using an `--emit=lib` library              | `pkg-config --cflags --libs lib<name>` reads the emitted `.pc` (docs/FFI.md §8); the CI check `static-lib.ts` uses it |
| `just`          | justfile                                                             | the runtime build (pinned `1.59.0` in `mise.toml`)       |
| `zig`           | justfiles (T9.1, T11.2)                                              | memory-core objects into `libjsrt.a`, std backings into `libjsrt_std.a` (pinned `0.17.1` in `mise.toml`; required) |
| `pkg-config`    | justfile                                                             | finding ICU; absent means the feature build reports it missing |
| `diff`          | `just -f packages/runtime/justfile -d packages/runtime runtime-test` | the print corpus against Node, byte-for-byte             |
| `nm`            | `packages/tests/impact/` (`test:impact:record`)                      | which `libjsrt.a` members a test's binary linked (Task 6.17); a missing `nm` records "all of the runtime" |
| `git`           | `packages/tests/impact/` (`test:impact`)                             | the diff against the impact map's commit                  |

`clang` (and the rest of LLVM) and `zig` 0.17.1 are `mise install` on Unix. The others still come from the Xcode
command-line tools (`xcode-select --install`) on macOS and from `binutils`/`pkg-config`/
`diffutils` on Debian/Ubuntu. A missing compiler is a diagnostic with the install hint (`STA0022`),
not a crash.

### macOS SDK fallback for a stale bundled linker

The pinned conda clang ships its own `ld`, which can lag the installed Xcode SDK: when the
SDK's `.tbd` files name arch variants the bundled `ld` cannot parse, every Darwin link
fails. The CLI link (`packages/compiler/src/cli/build.ts`), the justfile's `runtime-test`
corpus link, and the test-side consumer links (export-stubs, the FFI C-consumer) all handle
this the same way — one retry under the newest Command Line Tools SDK the old parser can
still read (`packages/compiler/src/support/toolchain.ts`), only after a failure carrying
that exact signature, never for an explicit `--cc`, config `cc` or `CC`. Green-path cost is zero; nothing is
recorded in `link-flags.txt`. Do not rebuild the runtime archive (`just runtime`) while a
golden run is linking against it — `ar` rewriting `libjsrt.a` mid-link surfaces as a
transient `library not found for -ljsrt` in exactly one fixture.

## Full local test runs

`pnpm run ci` keeps its stage order and complete checks. Full `test:subset` and `test:golden`
runs (including the golden stage of `test:asan`) automatically use up to four worker processes.
The count is capped by available CPU parallelism, `STATOR_TEST_JOBS` when set, and one worker
per 2 GiB of total RAM. Fewer than 32 fixtures run in-process to avoid process startup overhead.
Automatic workers divide the subprocess pool budget among themselves instead of each spawning
one subprocess per host core. Reports and exit statuses are the same as the serial run.

- `STATOR_TEST_JOBS=1 pnpm run test:subset` disables automatic sharding and runs serially.
- `node packages/tests/golden/run.ts --shards=1` selects one worker explicitly, preserving the
  subprocess pool inside it; `--shards=N` selects N workers. Explicit sharding retains the
  existing per-worker `STATOR_TEST_JOBS` pool width.
- `--filter`, `--only`, a direct `--shard=N/M`, and `STATOR_IMPACT_RECORD` disable automatic
  fan-out. An explicit `--shards=N` still takes precedence. Impact recording should use the
  existing `test:impact:record` command, which sets its required serial environment.

## Not yet required

These arrive with the phase that needs them; do not add them to CI before that:

- ~~**Ryū**~~ — **vendored** (2026-10-24, plan-notes 385; T33). `packages/runtime/vendor/ryu/` pins `v2.0` (`72e18e8…`); `shortest_digits()` in `runtime/src/jsrt_print.c` calls `d2s_buffered` and parses the `(s, k, n)` ECMA-262 step 5 wants. It was scheduled on §12's optimization ladder (owner's call, plan-notes 190) because the round-trip search already matched Node byte-for-byte; the directed T33 card landed the vendor drop and the swap without waiting for the bench noise floor, so §12 loses this rung. See plan-notes 385.
- **Test262 corpus** — fetched on demand (`pnpm run test262:fetch`) into `tests/test262/corpus/` or `$STATOR_TEST262`. The runner, pin, and ratchet are in-tree; `pnpm run test262` is a CI heartbeat, not part of `pnpm run ci`.
- **Node test suite corpus** — the `test/parallel` files `tests/node-suite/expectations.json` selects, fetched from the tag in `tests/node-suite/pin.json` (the `.node-version` Node) into `tests/node-suite/corpus/` or `$STATOR_NODE_SUITE` by `pnpm run test:node-suite`, which then runs them through vitest (plan.md §11c T11.7). Not part of `pnpm run ci` (it needs the network); `ci` checks the expectations file's shape in `unit/node-suite.test.ts` and its counts in `docs/NODE.md`.
  - **Pool width (`STATOR_TEST_JOBS`)** — `packages/tests/support/parallel.ts` runs compile/execute work on a fixed-size pool. Default width is `os.availableParallelism()` (one slot per logical core). Set `STATOR_TEST_JOBS=N` to override: raise it on a quiet machine with headroom, lower it (`1` forces serial) when debugging a flaky failure or when sharing a CI box that must not be saturated.
  - **Results JSON** — compact by de