---
title: "Claude Code, ahead of time"
tags:
  - stator
  - research
---

# Claude Code, ahead of time

One machine, one input, two compilers. [Bun 1.4.5](https://bun.sh) `bun build --compile` produces a native binary of `@anthropic-ai/claude-code@2.1.112`. Stator (`--mode=js --node`) does not: the frontend rejects the program, and no runtime number below is a Stator measurement. The harness, the raw JSON, and the markdown tables live in [`bench/claude-code/`](../bench/claude-code/README.md).

## What was compiled

`npm view @anthropic-ai/claude-code version` on 2026-12-09 returned **2.1.337** (`latest`). The `stable` dist-tag was 2.1.332. From 2.1.113 on, the published package is a launcher: `cli-wrapper.cjs` finds a per-platform optional dependency and runs that native binary. Those bytes are already compiled. They are not a Stator or Bun input, and this comparison does not decompile them.

**2.1.112** is the last published release whose `bin` is `cli.js` (an ES module bundle, about 13.7 MB). That is the program both compilers were asked to build. Bun's binary prints `2.1.112 (Claude Code)`. The package is proprietary: the harness downloads it into a temp directory, and this repository does not contain it.

`stator explain --mode=js --node` on the 2.1.337 wrapper is also `not-yet (STA1214)`. The hits are the bundler's CommonJS interop helper (`Object.defineProperty`, `Object.getOwnPropertyDescriptor`, `Object.setPrototypeOf`, `Object.preventExtensions`, `Symbol`) and `new Error(message, { cause })`. The same gaps are issues [#379](https://github.com/pyrlyn/stator/issues/379), [#381](https://github.com/pyrlyn/stator/issues/381), and [#382](https://github.com/pyrlyn/stator/issues/382).

## Comparison

| Metric | Stator | Bun 1.4.5 | Delta | Winner |
|---|---|---|---|---|
| `--version` warm, median | no binary | 289.6 ms | no Stator process | Bun |
| `--version` warm, p95 | no binary | 300.0 ms | no Stator process | Bun |
| `--version` cold, median | no binary | 386.7 ms | no Stator process | Bun |
| `--version` cold, p95 | no binary | 411.2 ms | no Stator process | Bun |
| `--help` warm, median | no binary | 376.2 ms | no Stator process | Bun |
| `--help` warm, p95 | no binary | 394.5 ms | no Stator process | Bun |
| `auto-mode defaults` warm, median | no binary | 444.7 ms | no Stator process | Bun |
| `auto-mode defaults` warm, p95 | no binary | 464.4 ms | no Stator process | Bun |
| Peak RSS, `--version` median | no binary | 110,846 KB | no Stator process | Bun |
| Peak RSS, `--help` median | no binary | 142,762 KB | no Stator process | Bun |
| Peak RSS, `auto-mode defaults` median | no binary | 194,970 KB | no Stator process | Bun |
| Heap | no process | not exposed by the binary | neither measured | — |
| CPU time, `--version` (user+sys, median) | no binary | 0.295 s (101% CPU) | no Stator process | Bun |
| CPU time, `--help` (user+sys, median) | no binary | 0.390 s (107% CPU) | no Stator process | Bun |
| CPU time, `auto-mode defaults` (user+sys, median) | no binary | 0.510 s (122% CPU, p95 124%) | no Stator process | Bun |
| Throughput, `auto-mode defaults` | no binary | 2.25 commands/s, 32,179 bytes/s | no Stator process | Bun |
| Binary size | none | 144,554,160 bytes | Bun produced the only binary | Bun |
| Compile time, median | 72.33 s, exit 1, no binary | 0.773 s, exit 0 | rejection vs a binary | Bun |

Warm runs: hyperfine 1.18.0, 3 warmup runs, 15 measured runs. RSS and CPU: `/usr/bin/time -v` (GNU time 1.9), 10 runs. Cold `--version`: page cache dropped before each of 10 runs (median 386.7 ms, p95 411.2 ms).

`auto-mode defaults` needs no API key and no network. It writes 14,309 bytes of local configuration. It does not talk to the model, so the throughput figure is commands and bytes, not tokens. A local HTTP stub was not built: a real offline command exists.

Pinned Node 26.7.0 running the same `cli.js` (reference only, not a column above): `--version` median 331.0 ms (p95 342.2), `--help` 484.0 ms (p95 520.8), `auto-mode defaults` 570.7 ms (p95 606.6).

### Stator did not get as far as codegen

| Attempt | Result |
|---|---|
| `explain`, 6 GB heap | exit 0 (explain exits 0 on a not-yet verdict), wall 164.16 s, max RSS 5,776,684 KB, `cli.js: not-yet (STA1214)`, 14,724 diagnostics |
| `build`, default heap, Node 22.23.5 | signal 6 / exit 134, wall 41.64 s, max RSS 2,305,216 KB, V8 `JavaScript heap out of memory`, no binary |
| `build`, 8 GB heap, Node 26.7.0 | exit 1, wall 72.33 s, user 94.60 s + sys 4.05 s, 136% CPU, max RSS 4,520,716 KB, no binary |

Code totals from the explain header: STA1214 ×13549, STA0012 ×548, STA1212 ×364, STA1201 ×115, STA1213 ×96, STA1205 ×28, STA1210 ×14, STA1215 ×7, and one each of STA1207, STA1211, STA1216.

Two reduced programs do compile and then fail at run time, which is why they are separate issues. `WebAssembly.compile` explains as `dynamic`, the binary links, and it throws `ReferenceError: WebAssembly is not defined` ([#397](https://github.com/pyrlyn/stator/issues/397)). `createRequire(import.meta.url)("./addon.node")` explains as `dynamic` and throws `MODULE_NOT_FOUND` with the file present on disk ([#398](https://github.com/pyrlyn/stator/issues/398)). Neither is a Claude Code workload, and neither is in the table.

STA1210 and STA1215 (14 and 7) are locale formatting. They need the ICU runtime (`just runtime-intl`), which is an existing build, so they are not filed as missing features. The single STA1211 is a `RegExp.prototype.exec` shape; a plain `/a(b)/.exec` explains as `dynamic`, so no issue was opened for it.

## Environment

| | |
|---|---|
| Date | 2026-12-09 |
| OS | Ubuntu 24.04.5 LTS, Linux 6.18.67+, x86_64, KVM |
| CPU | 4 vCPU Intel Xeon, family 6 model 207 stepping 2, 1 thread per core, L2 8 MiB, L3 320 MiB |
| RAM | 15 GiB |
| Stator | `ea8ceb5bc027dfde7030729ab7769bfb5bc210b2` |
| Node (the build that finished) | 26.7.0, `--max-old-space-size=8192` |
| Node (default-heap OOM) | 22.23.5 at `/exec-daemon/node` |
| Bun | 1.4.5, installed with `mise use -g bun@1.4.5` |
| Clang | 21.1.8 |
| Hyperfine | 1.18.0 |
| GNU time | 1.9 |

## Issues

Each one is a reduced program, checked against open issues before it was filed. The counts are how often that family appeared in the 2.1.112 explain.

| Issue | Gap |
|---|---|
| [#378](https://github.com/pyrlyn/stator/issues/378) | Class expressions, and a class value evaluated more than once (971) |
| [#379](https://github.com/pyrlyn/stator/issues/379) | `Object.defineProperty`, `Object.create`, descriptor and prototype helpers (939 of `defineProperty`) |
| [#380](https://github.com/pyrlyn/stator/issues/380) | `class X extends Error` (463) |
| [#381](https://github.com/pyrlyn/stator/issues/381) | `new Error(message, { cause })` |
| [#382](https://github.com/pyrlyn/stator/issues/382) | `Symbol` (STA1212 ×364) |
| [#383](https://github.com/pyrlyn/stator/issues/383) | `BigInt` (STA1213 ×96) |
| [#384](https://github.com/pyrlyn/stator/issues/384) | `async function*` reported as STA1201, while a generator method explains as `static` (115) |
| [#385](https://github.com/pyrlyn/stator/issues/385) | Destructuring in `for-of` (530) |
| [#386](https://github.com/pyrlyn/stator/issues/386) | `new Set(iterable)` / `new Map(iterable)` (528 and 76) |
| [#387](https://github.com/pyrlyn/stator/issues/387) | `Promise.resolve()` with no argument, `Promise.race`. Both are accepted now, and T86 handles synchronous iterables in `Promise.all`. |
| [#388](https://github.com/pyrlyn/stator/issues/388) | Property assignment and method calls on ordinary objects (1235 method calls, 194 assignments) |
| [#389](https://github.com/pyrlyn/stator/issues/389) | `delete` on a static shape (STA1205 ×28) |
| [#390](https://github.com/pyrlyn/stator/issues/390) | `import()` with a computed specifier (STA1207 ×1) |
| [#391](https://github.com/pyrlyn/stator/issues/391) | Tagged templates (317 in this snapshot). T88 covers functions, named and computed methods, class `super` tags, `String.raw` and the template’s `raw` descriptor in JS mode. Bundle count not remeasured. |
| [#392](https://github.com/pyrlyn/stator/issues/392) | `arguments` inside a function, reported as the global `arguments` |
| [#393](https://github.com/pyrlyn/stator/issues/393) | `node:` modules with no file under `packages/node` |
| [#394](https://github.com/pyrlyn/stator/issues/394) | Missing members of modules that do have a file (`randomUUID`, `allocUnsafe`, …) |
| [#395](https://github.com/pyrlyn/stator/issues/395) | checkJs diagnostics that stay fatal for JavaScript Node runs (STA0012 ×548) |
| [#396](https://github.com/pyrlyn/stator/issues/396) | `new Proxy` reported as STA1214; the subset fixture expects STA1203 |
| [#397](https://github.com/pyrlyn/stator/issues/397) | `WebAssembly.compile` links, then `WebAssembly is not defined` |
| [#398](https://github.com/pyrlyn/stator/issues/398) | `createRequire` of a `.node` addon is `MODULE_NOT_FOUND` |
| [#399](https://github.com/pyrlyn/stator/issues/399) | `Promise.prototype.constructor` (STA1216 ×1 in the original run). Both compilers support the plain global read (#412, T87) and JS instance reads such as `Promise.resolve(1).constructor`. |

## Optimization plan

Stator loses every measured metric because it never emits a binary. The gap against Bun is the whole Bun result: a 144,554,160-byte executable, median compile 0.773 s, `--version` median 289.6 ms warm and 386.7 ms cold, `--version` RSS 110,846 KB. There is no Stator startup time, RSS, or throughput to subtract. Expected gain below is "this refusal goes away" or "a binary exists and can be timed". No millisecond saving is claimed for a program that does not run.

### P0 — the frontend rejects the language the bundle is written in

These are independent, and any one of them still leaves the build red. Together they are what has to move before a runtime number exists. The compile-time cost of failing is already measured: 72.33 s and 4.5 GB RSS to print the refusals, against Bun's 0.773 s to emit a binary.

1. **Class objects.** Metric: a successful compile. Measured gap: 971 diagnostics of "using a class as a value whose evaluation can repeat", plus class expressions, and `new` of that value. Root: `classValueVerdict` in `packages/compiler/src/frontend/gate.ts` (line 1530) accepts a class as a value only when `hasOneClassObject` says it is one file-scope constant. A class expression is refused at line 4698. Fix: lower each evaluation to its own constructor, and accept `new` of that value. Expected gain: those refusals disappear. [#378](https://github.com/pyrlyn/stator/issues/378).

2. **Object reflection.** Metric: a successful compile, and the 2.1.337 launcher, which fails inside the bundler helper rather than in user code. Measured gap: 939 `Object.defineProperty`, 194 `Object.create`, plus descriptor, prototype, and `preventExtensions` diagnostics. Root: `OBJECT_STATIC_OWNER` in `gate.ts` (line 6887) assigns phase 8 to `create`, `defineProperty`, `defineProperties`, `getOwnPropertyDescriptor`, `getOwnPropertyDescriptors`, `getPrototypeOf`, and `setPrototypeOf`. The calls are refused at lines 2957 and 6047. Fix: implement those operations on the dynamic object (the shape table in `packages/runtime/src`). Expected gain: the helper the bundler emits becomes legal, which is also what the latest launcher needs. [#379](https://github.com/pyrlyn/stator/issues/379).

3. **Method calls and property writes.** Metric: a successful compile. Measured gap: 1,235 "method calls are not yet supported" and 194 "assignment to anything but a variable". Root: the call gate in `gate.ts` accepts an Unknown receiver (line 3430) and then falls through to `notYet('method calls are not yet supported', 5)` at line 3470. Assignment of a property is line 2173; compound assignment is line 2028. Fix: in js mode, a receiver that is not a class instance should take the dynamic call the Unknown path already uses, and a property write should go through the shape table. Expected gain: about 1,400 refusals. [#388](https://github.com/pyrlyn/stator/issues/388).

4. **Globals used as values.** Metric: a successful compile. Measured gap: "the global 'Error'" 1,361 times, `TypeError` 353, `arguments` 177, plus `Reflect`, `globalThis`, and `Object`. `new Error("boom")` explains as `static`. Root: the global catch-all at `gate.ts` line 1341. The comment there says the HIR has no vocabulary for the global object, so a use that is not a direct call is not-yet. Fix: lower a reference to a global the runtime already implements (`Error`, `TypeError`, `Object`, `Reflect`, `globalThis`, `encodeURIComponent`) to that intrinsic. `arguments` inside a function is the arguments object and should be `STA1202`, which `docs/DIAGNOSTICS.md` already allocates; today it hits this same catch-all ([#392](https://github.com/pyrlyn/stator/issues/392)). `class X extends Error` is the sibling gap at the `extends` clause ([#380](https://github.com/pyrlyn/stator/issues/380)). Expected gain: the single largest message goes away.

5. **Symbol and BigInt.** Metric: a successful compile. Measured gap: STA1212 ×364, STA1213 ×96. Root: `symbolNotYet` in `gate.ts` (line 949, reached from line 1407) and the BigInt not-yet at the literal. Both are refused before codegen. Fix: a runtime representation for each, then accept the literal and the global. Expected gain: those two codes go to zero on this bundle. [#382](https://github.com/pyrlyn/stator/issues/382), [#383](https://github.com/pyrlyn/stator/issues/383).

6. **The rest of the language surface this bundle actually uses.** Each is a small gate arm and a large count: `for-of` destructuring at `gate.ts` line 6655 (530, [#385](https://github.com/pyrlyn/stator/issues/385)); `new Set` / `new Map` from an iterable at line 5554 (528 and 76, [#386](https://github.com/pyrlyn/stator/issues/386)); `Promise.race` missing from `PROMISE_STATICS` at line 6902 ([#387](https://github.com/pyrlyn/stator/issues/387)); remaining tagged-template forms (317 original reports, [#391](https://github.com/pyrlyn/stator/issues/391)); `async function*` reported with the generic generator message at line 3734 even though a generator method explains as `static` (115, [#384](https://github.com/pyrlyn/stator/issues/384)); `delete` STA1205 (28, [#389](https://github.com/pyrlyn/stator/issues/389)); computed `import()` at line 699 (1, [#390](https://github.com/pyrlyn/stator/issues/390)); the Error options argument at line 5621 ([#381](https://github.com/pyrlyn/stator/issues/381)). Expected gain: each arm is one refusal family. None of them, alone, yields a binary.

7. **WebAssembly must fail closed.** Metric: a binary that does not throw on the first WASM load. Measured gap: a reduced `WebAssembly.compile` explains as `dynamic`, links, and throws `ReferenceError: WebAssembly is not defined`. `jsrt_init` in `packages/runtime/src/jsrt_value.c` (line 52) does not install a `WebAssembly` global, and `packages/runtime` has no such object. The 2.1.112 bundle calls `WebAssembly.compile` and `WebAssembly.instantiate`. Fix: refuse the global at the gate until the runtime provides it, so the build fails with a diagnostic instead of a running crash. Expected gain: the failure moves from run time to compile time. A real `WebAssembly` implementation is a larger piece of work than the refusal. [#397](https://github.com/pyrlyn/stator/issues/397).

### P1 — the Node platform the bundle imports

After P0 the build is still red. Explain reported on the order of 570 diagnostics that name a `node:` module or a missing member, and 548 fatal `STA0012`s. An `error` verdict outranks `not-yet`.

1. **Modules with no `packages/node` file.** Root: `classifyNodeSpecifier` in `packages/compiler/src/frontend/node.ts` (line 112) and `landed` in `packages/node/src/module.ts` (line 109). Files that exist today are `assert`, `buffer`, `crypto`, `fs`, `module`, `os`, `path`, `perf_hooks`, `process`, and `timers`. The bundle imports `fs/promises` (154), `child_process` (41), `url`, `util`, `http`, `https`, `stream`, `events`, `net`, `async_hooks`, `vm`, `readline`, `zlib`, `tty`, `worker_threads`, and a long tail (`http2`, `tls`, `dns`, `v8`, `stream/promises`, `timers/promises`, `path/win32`). `require("node:worker_threads")` through `createRequire` is the same diagnostic. Fix: one module file per id, in the order the counts name. Expected gain: those `STA1214`s become imports. [#393](https://github.com/pyrlyn/stator/issues/393).

2. **Members of modules that already have a file.** Root: `packages/node/src/internal/crypto.ts` (hash only; `randomUUID` 62 and `randomBytes` 17 are the comments' not-yet list) and `packages/node/src/internal/buffer.ts` (`allocUnsafe` 34, plus the numeric read/write accessors). `fs` is missing `watch`, `rm`, `chmod`, the streams, and `constants`; `os` is missing `userInfo` and `constants`. Fix: land the members the bundle calls, in that count order. Expected gain: those member diagnostics go away. [#394](https://github.com/pyrlyn/stator/issues/394).

3. **Native addons.** The package loads `vendor/audio-capture/<platform>/audio-capture.node` and depends on `@img/sharp-*`. Root: `requireFrom` in `packages/node/src/module.ts` (line 139) throws `MODULE_NOT_FOUND` for every id that is not a built-in, before it looks at the filesystem. Measured on a reduced program: the `.node` file was on the require stack's directory and Stator still reported it missing; Node found the file and failed inside `dlopen`. Fix: resolve the path, `dlopen` it, and surface the load error Node surfaces. Expected gain: the audio and image addons fail the way Node fails, or load, instead of being reported missing. [#398](https://github.com/pyrlyn/stator/issues/398).

4. **checkJs fatals.** Metric: the build is allowed to reach the gate. Measured gap: STA0012 ×548, including `Cannot find name 'Bun'` (TS2580) and `Symbol.dispose` worded as a `lib` target change. `typeof Bun` is `"undefined"` in Node. An empty `if (false);` is legal JavaScript and is also `STA0012`. Root: `JS_MODE_RUNTIME_CODES` in `packages/compiler/src/frontend/program.ts` (line 325) includes TS2304 and not TS2580, which is only in `UNDECLARED_NAME_CODES` (line 47). The `lib`-target wording is a different code from TS2339, which is already in the set, so `Symbol.dispose` stays fatal. Fix: degrade the codes whose runtime answer is the same as the codes already in the set (`typeof` of an undeclared name is `"undefined"`, a value use is a `ReferenceError`), and stop rejecting an empty `if` body. Expected gain: an `error` verdict no longer outranks the not-yet list. [#395](https://github.com/pyrlyn/stator/issues/395). `new Proxy` is the related reporting bug: the subset fixture expects STA1203 and the gate emits STA1214 "new on this type" ([#396](https://github.com/pyrlyn/stator/issues/396)).

### P2 — startup, RSS, and compile time, after a binary exists

No Stator process ran, so this tier has no measured gap and no expected millisecond gain. The numbers to beat, once P0 and P1 produce a binary of this same `cli.js`, are Bun's on this host:

| Target | Bun, this host |
|---|---|
| `--version` warm median / p95 | 289.6 ms / 300.0 ms |
| `--version` cold median / p95 | 386.7 ms / 411.2 ms |
| `--version` peak RSS | 110,846 KB |
| `--help` peak RSS | 142,762 KB |
| `auto-mode defaults` peak RSS | 194,970 KB |
| `auto-mode defaults` median | 444.7 ms (2.25 commands/s, 32,179 bytes/s) |
| Binary size | 144,554,160 bytes |
| Compile time, median | 0.773 s (compiler RSS on one sample: 358,736 KB) |

The places to look, and only to look, after that binary exists:

- **Startup init.** `jsrt_init` in `packages/runtime/src/jsrt_value.c` (line 52) mallocs, checks the 48-bit pointer assumption, and sets up the GC before user code. GC construction is `packages/runtime/src/jsrt_gc.zig`. A cold-start gap against the 386.7 ms number would show up here and in the dynamic runtime's first-use tables, not in the type checker.
- **Value representation.** A js-mode program is NaN-boxed. The contract is `docs/VALUE.md` and `packages/runtime/include/jsrt_value.h`. Every property load on this bundle takes that path. A RSS gap against 110,846 KB for `--version` is the shape tables plus the boxed heap, measured with `/usr/bin/time -v` on the same command.
- **Compile time.** Today's 72.33 s is the cost of rejecting 14,724 diagnostics, and the default heap dies at 2.3 GB (exit 134) before it finishes. That cost is the checker holding the 13.7 MB bundle, not the C compiler. It is worth profiling only after the gate accepts the file; until then the 0.773 s Bun figure has no Stator success to compare it with.

Heap is unmeasured on both sides. The Bun binary does not expose a heap counter, and Stator never started.
