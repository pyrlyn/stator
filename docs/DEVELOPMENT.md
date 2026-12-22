---
title: "Development"
tags:
  - stator
  - guide
---

# Development

Toolchain setup and every check. Conventions are in [AGENTS.md](../AGENTS.md).

## Setup

Pinned in [`.node-version`](../.node-version) and [`mise.toml`](../mise.toml): Node 26.7.0, pnpm 12.15.0, LLVM clang 21.1.8, Zig 0.17.1, just 1.59.0. Full table: [[docs/TOOLCHAIN|docs/TOOLCHAIN.md]].

```
mise install
pnpm install --frozen-lockfile
pnpm --dir site install --frozen-lockfile
pnpm run runtime    # libjsrt.a, then libjsrt_std.a (the std/* backings) and libjsrt_interp.a (the engine)
```

The collector is pyrlyn/zgc, a Zig package the runtime recipe fetches (docs/VALUE.md §4.12); nothing to install. ICU is a separate `just -f packages/runtime/justfile -d packages/runtime runtime-intl` feature build.

## Commands

```
pnpm run ci              # Node and JS-source checks, typecheck, lint, dupes, runtime build, unit, runtime corpus, subset, golden, selfhost, builtins, NODE.md freshness, leak, sanitizers
pnpm run test            # unit tests (vitest)
pnpm run test:impact     # only the tests your changes reach (all harnesses; needs test:impact:record)
pnpm run test:subset     # feature × mode decision matrix
pnpm run test:golden     # compile + run vs the pinned Node, byte-for-byte
pnpm run test:selfhost   # Stator explains (and builds) its own packages; per-code counts may only shrink
pnpm run test262         # Test262 slice (CI runs it in 8 shards; corpus fetched separately)
pnpm run test:node-suite # Node's own test/parallel slice through vitest (fetches its pinned corpus)
pnpm run differential    # fuzzer vs Node
just -f packages/runtime/justfile -d packages/runtime runtime             # libjsrt.a (clang -O2 -Werror; thin LTO where the linker can read it)
just -f packages/runtime/justfile -d packages/runtime runtime-asan        # ASan/UBSan archive
just -f packages/std/justfile -d packages/std std                         # libjsrt_std.a, the std/* backings (Zig)
just -f packages/engine/justfile -d packages/engine interp                # libjsrt_interp.a and stator-engine (Zig)
```

Dev runs TypeScript directly on the pinned Node — no `pnpm run build` step for the CLI. GitHub Actions (`.github/workflows/ci.yml`) runs the same steps fanned out across jobs and platforms on pull requests and pushes to `main`, plus Test262, FFI, ICU, the Zig suites (`zig-core:test`, `interp:test`, `test:zigdiff`; `engine:test` is nightly) and the gcc goldens. The `correctness gate` job fails if any of those suites was skipped instead of executed (issue #358); see `docs/TOOLCHAIN.md` for which checks are required to merge versus full correctness. `.github/workflows/nightly.yml` runs the differential fuzzer, the engine tests and the impact map daily, and the benchmark weekly.

Self-hosting plan (V-style bootstrap): [[SELF-HOSTING|SELF-HOSTING.md]].

## Reading benchmark comparisons

`pnpm run bench:record` still checks the full Stator set against the previous recording
on this host. In the comparison table, read each reference and Stator **on the same row**.
Both geometric means use only successful, output-matched runs with positive finite times
for the same program keys. The JSON records those keys and omissions per reference under
`comparisons`. A missing engine or empty intersection has no mean. The separate
`statorOnly` list includes native startup and FFI.

These are best-of-five process wall times including startup. Compilation, peak RSS and
binary size have separate fields. See [[ENGINE#4. Tests and benchmark|engine benchmarks]]
for the warmed protocol. Old generated tables without a shared count used independent sets.
