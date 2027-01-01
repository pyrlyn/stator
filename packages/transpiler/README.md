# Stator Transpiler

A TypeScript compiler written in Zig.

By default, type errors allow emission. `noEmit` disables it and `noEmitOnError` blocks it on diagnostics.
Before building the output tree, the shared planner checks destinations against every program input
(TS5055) and one another (TS5056). It checks an explicit `rootDir` (TS6059) and resolves existing
ancestors under `outDir`, rejecting escapes and unresolved links (TS5033). On macOS and Windows
the planner folds ASCII case. It checks multiply linked files by inode, conservatively assuming a
single filesystem. The tree must remain stable between planning and writing.

A rejected plan writes nothing. With `noEmitOnError`, the cross-input fixture reports TS5055 and
leaves the tree unchanged with both pinned tsc 7.0.2 (exit 1) and Stator (exit 2). An I/O failure
during emission returns 1 and can leave files already written. There is no multi-file rollback.

In checked JavaScript an open object literal without `length` cannot satisfy an array
or tuple constraint merely by allowing new properties. This lets overloads such as
`Promise.all` infer the element type of an iterable object (T86).

```bash
stator-transpiler check            # type-check the project
stator-transpiler build            # type-check and emit JavaScript
stator-transpiler scan             # parse the whole project in parallel, print stats
stator-transpiler test             # compile and run *.test.ts files in parallel on Node or Bun
```

Build with Zig 0.17.1: `zig build -Doptimize=ReleaseFast`.

On macOS, `scripts/pgo.sh` builds `zig-out/bin/stator-transpiler-pgo` with profile-guided optimization, which needs clang and a project to train on. On VS Code it runs 26% fewer instructions and takes 16-19% less time at `-j 16`, with the same output.

Train on a representative project, then use the generated binary for subsequent checks or builds:

```bash
mise exec conda:clang@23.1.4 conda:llvm-tools@23.1.4 -- \
  bash scripts/pgo.sh -p /path/to/project --lib-dir /path/to/typescript/lib -j 16
zig-out/bin/stator-transpiler-pgo build -p /path/to/project --lib-dir /path/to/typescript/lib -j 16
```

The PGO binary is optimized for the build machine. Training is a one-time build step, repeated when rebuilding after source changes; it is not part of each project compilation. Reproducible instruction-count comparisons on the existing test projects are recorded in [the T60 report](../../plan/T60/instructions-report.md).

`--all-diagnostics` also shows semantic errors when the project has syntax errors, which the default, like the tsc command line, holds back.

Under `module: "NodeNext"`, `export = value` in a CommonJS file emits
`module.exports = value`. The project resolver supplies the file format for
`.cts` and for `.ts` in a `"type": "commonjs"` package. This covers the assignment
only. Other module transformations and byte-for-byte tsc output are outside this check.
Install the reference with `(cd tests && npm ci --ignore-scripts)` before running
`bash tests/emit/commonjs.sh`.

`check` and `build` accept documented `compilerOptions` field names as trailing `--option` / `--option value` flags (same names as `tsconfig.json`). Unknown options report `TS5023`, or `TS5025` with the closest name; a value of the wrong type reports `TS5024`; a missing `extends` target reports `TS5082` instead of being ignored. The same holds for `compilerOptions` in `tsconfig.json`, where a command-line-only name reports `TS6266`, `outFile` reports `TS5102` and `null` takes back an inherited value. A build with any of these errors writes nothing. Type errors are still reported beside them, as in tsc.

`build` writes JavaScript only. With `declaration`, `declarationMap`, `sourceMap`, `inlineSourceMap`, `incremental` or `composite` on, it prints a warning for each and still writes the JavaScript. `emitDeclarationOnly` is an error, because every file it would write is one the project did not ask for.

`target`, `module`, `moduleResolution`, `moduleDetection`, `jsx`, `newLine` and the names in `lib` take tsc 7.1.2's values, in any case. Any other value reports `TS6046`. `target=ES5`, `module=AMD`, `UMD` or `System`, and `moduleResolution=node`, `node10` or `classic` report `TS5108`, because tsc 7 removed them. An item of the wrong type in a list reports `TS5024`.

On the command line, `check` and `build` read values as tsc does:

- a list is split at commas: `--lib es2022,dom`
- a boolean takes an optional `true` or `false`: `--noEmit false`
- `null` takes back what the tsconfig set
- an option without its value reports `TS6044`

## JavaScript type inference

Standalone checking follows TypeScript 7.0.2. The Stator compiler requests TypeScript 6.0.3
inference through the internal project configuration. In that configuration, a JavaScript
function with instance assignments has both call and construct signatures. Its ordinary
calls keep their own return type.

- When choosing between function expressions with `?:` or `||`, the checker detects recursive return inference. Under `noImplicitAny` it reports the cycle instead of assuming the fallback's return type.
- On JavaScript function declarations, consecutive JSDoc `@overload` blocks with typed parameters and returns supply the public signatures in source order. The implementation annotation types the body.
- For properties added to JavaScript objects by `Object.defineProperty` with a literal key and descriptor, the checker infers the value or getter result. Getter-only properties and data properties with omitted or false `writable` are read-only.

## Performance

A two-file project, `tests/fixtures/function-body-across-files`, at default threads. Medians of 150 interleaved rounds on an Apple M3 Max:

| Compiler | Wall | Cycles | Instructions | Peak RSS |
| --- | --- | --- | --- | --- |
| Stator Transpiler | 19.7 ms | 68 M | 186 M | 22.4 MiB |
| tsrs `--fast` | 39.5 ms | 327 M | 939 M | 58.5 MiB |
| tsc-rs `--fast` | 53.1 ms | 262 M | 900 M | 79.8 MiB |
| tsc 7.1.0-beta | 131.2 ms | 795 M | 2,362 M | 91.9 MiB |

All four report 11 errors. Native binaries: Stator Transpiler `0a38da8` built with ReleaseFast and no PGO, tsrs 0.20.1-ts7.1.0-beta, tsc-rs 0.8.0, typescript 7.1.0-beta.

## Tests

```bash
zig build test                      # unit tests
(cd tests && npm ci --ignore-scripts)  # pinned tsc and libraries
bash tests/emit/commonjs.sh         # NodeNext export assignment vs pinned tsc and Node
bash tests/emit/run.sh              # emit plan / noEmitOnError fixtures (no registry publish)
bash tests/differential.sh          # fixtures against the real tsc
bash tests/ts7/sync.sh              # fetch TypeScript 7's tests at the pinned commit
bash tests/ts7/sync.sh main         # move the pin to a newer commit
node tests/ts7/run.mjs              # run them, fail if a passing test stopped passing
node tests/ts7/run.mjs --update-passing   # record newly passing tests
```

`run.mjs` also takes `--filter <regex>`, `--limit <n>`, `--jobs <n>`, `--verbose` and `--keep`, and `STATOR_TRANSPILER` picks the binary. Results land in the ignored `tests/ts7/results/`.

