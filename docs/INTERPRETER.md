---
title: "The interpreter (Phase 14)"
tags:
  - stator
  - spec
---

# The interpreter (Phase 14)

`js` mode's second fallback: the code compiled code cannot run (`eval`, `new Function`, and the
`not-yet` constructs §6 assigns to it) runs in an interpreter linked into the binary. This is the
design T14.0 settled (plan.md §11f, plan-notes 396). The cards that build it are
[`plan/T14.1`](../plan/T14.1/task.md) to [`plan/T14.4`](../plan/T14.4/task.md).

Fallbacks are tried in this order: compiled static code, compiled dynamic code (NaN-boxed values,
shapes, ICs), then the interpreter. `ts` mode never reaches it: `eval` stays `STA1101` and
`new Function` stays `STA1103`, permanently.

## 0. The spike

The design rests on a measured spike, run on 2026-11-06 on an Apple M3 Max (arm64), macOS, clang
21.1.8, Zig 0.17.0, Node 26.7.0, from `origin/main` at `5decef0`.

- **Evaluator spike.** A 720-line strict-TypeScript evaluator for a small subset (numbers, strings,
  `let`/`var`/`const`, `if`, `while`, functions, closures, calls, binary operators) with two
  execution models over one parser: a tree walker with a `Map` per scope, and a bytecode stack VM
  whose names are resolved to `(depth, slot)` at compile time. Compiled by Stator in `ts` mode and
  imported from a `js`-mode program (`main.js`), it printed what Node prints for
  `1 + 2 * 3 - 4 / 8`, `'a' + 1 + 2`, a function body with a `while` loop, and a `SyntaxError`
  caught by the caller.
- **Parser spike.** The Stator Transpiler parser (`packages/transpiler/src/parser.zig`, plan/T41) driven by
  a 25-line Zig program that parses an in-memory source.

The spike's sources are not committed; this section and plan-notes 396 hold its numbers.

| Measurement                                                                 | Value                      |
| --------------------------------------------------------------------------- | -------------------------- |
| `fib(25)` through the tree walker, Stator-compiled                          | 1.20–1.26 s                |
| `fib(25)` through the bytecode VM, Stator-compiled                          | 0.41–0.43 s                |
| The same evaluator under Node 26.7.0 (JIT)                                  | tree 37–45 ms, VM 30–31 ms |
| Parse 657,780 bytes (20,000 statements), spike parser, Stator-compiled      | 316–318 ms                 |
| Same, spike parser under Node                                               | 25–31 ms                   |
| Same, Stator Transpiler parser, Zig `ReleaseFast`                                   | 7–8 ms                     |
| Same, Stator Transpiler parser, Zig `ReleaseSmall`                                  | 11–12 ms                   |
| Binary, `js`-mode `console.log` only (stripped)                             | 256,240 B                  |
| …plus the spike's parser and tree walker (stripped)                         | 308,256 B (+52,016)        |
| …plus the spike's parser and bytecode VM (stripped)                         | 325,168 B (+68,928)        |
| Stator Transpiler parser alone over an empty Zig program, `ReleaseSmall` (stripped) | +66,112 B                  |
| Stator Transpiler parser alone over an empty Zig program, `ReleaseFast` (stripped)  | +132,240 B                 |

The spike also found two compiler bugs, which plan-notes 396 lists: `.length` on a dynamically read
receiver (fixed, pyrlyn/stator#248) and the method-call receiver guess (fixed for direct calls by
plan-notes 395; the spike worked around it).

## 1. The parser: Stator Transpiler's, in Zig

Options measured (the creator chose (d), 2026-11-06):

- **(a) The `typescript` package's parser, compiled by Stator in `js` mode.** It does not build:
  `statorc explain lib/typescript.js --mode=js --node` stops with `STA0013` (the checker runs out
  of stack) after 2.8 s. It waits on T11.4 and tree-shaking (Phase 12), and the compiler is moving
  off `typescript` anyway (plan/T41).
- **(b) A maintained ECMAScript parser in TypeScript, vendored.** The only maintained candidate is
  meriyah 7.4.1 (ISC, 15,754 lines, `github.com/meriyah/meriyah` at `a1ccee4`, 2026-10-26).
  Under the locked `tsconfig.json` and the `ts`-mode gate it raises 383 diagnostics: 21 `enum`
  declarations (`erasableSyntaxOnly`), 30 `any`, 131 strict-mode type errors, 110 explicit type
  arguments on calls, and more. Vendoring it means maintaining a fork. esprima (4.0.1, last change
  2023-04-30) is unmaintained; acorn is JavaScript.
- **(c) A parser written here, in strict TypeScript.** It needs §0.3 edited, and the spike's parser
  is 30–40 times slower than (d) after Stator compiles it.
- **(d) Stator Transpiler's parser, in Zig.** The project's own parser (plan/T41), so §0.3 holds: no new
  parser is written, and a gap is fixed in Stator Transpiler with a regression test (AGENTS.md golden
  rule 5). 7–12 ms for 640 KB, and 66 KB in `ReleaseSmall`.

The interpreter imports the parser as a Zig module of its own, rooted at Stator Transpiler's
`src/erase.zig` (the parser plus the type erasure TypeScript input goes through), because Stator
Transpiler's `lib.zig` does not export it (`packages/engine/build.zig`, `src/parse.zig`, T14.1). `parse` reads `eval` code with
the Script goal (ECMA-262 §19.2.1), or a module. `parseFunction` builds CreateDynamicFunction's
source text (§20.2.1.1.1), `<prefix> anonymous(<params>\n) {\n<body>\n}`, and parses it once. It
keeps the tree only when it is that one function with its parameters and its body where the text
put them: a piece that closes its own bracket early (`a) {}; f(b`) moves one of them, which is
what parsing the two pieces separately catches.

Early errors become a `SyntaxError` thrown at run time through `jsrt_throw_error`
(`src/interp.zig`). The check is the error's TYPE, which is exactly
what Test262 negative tests ask. The message is Stator Transpiler's diagnostic text, which is tsc's
wording. Module syntax under the Script goal is the exception and uses Node's text. Golden
fixtures print `e.name`, never the message, because message parity with Node is not settled.

**Parse rate** (plan-notes 401). `pnpm run test262:interp-parse` runs Test262's `test/language/`
through `parse` in every mode a test's flags ask for. At the pin it passes 19,162 of 23,726 tests
(80.76%), at about 190 MiB/s. The counts are ratcheted per directory in
`packages/engine/test262-parse.json`. The rest is Stator Transpiler's to close:

- 3,444 tests parse but must not. These are early errors Stator Transpiler reports in its binder or
  checker, or not at all.
- 1,120 tests are rejected though valid. These are syntax it does not read.

## 2. Execution model: bytecode, in Zig

The evaluator is Zig in the runtime (the creator chose this on 2026-11-06, replacing plan-notes
300's strict-TypeScript package; AGENTS.md golden rule 9 gives runtime code to Zig). It compiles
the Stator Transpiler AST to bytecode and runs that.

- **Why bytecode.** On the spike the bytecode VM ran `fib(25)` 2.9 times faster than the tree
  walker. Most of the gap is that the compiler resolves every name to a slot once, which a tree
  walker can only do by annotating the tree; resumable frames (§5) are also simpler when the state
  is a program counter and a register file rather than a native call stack. QuickJS made the same
  choice.
- **Shape.** One compile pass per function: scope analysis resolves each binding to a register, a
  closure cell, or (only under a direct `eval` or `with`, §3) a name looked up at run time.
  Instructions are a flat `u8` stream with inline operands; constants and nested function
  templates sit in per-function tables. The AST is dropped after compilation.
- **Values.** Registers hold `jsrt_value`. The interpreter holds no value model, object model or
  GC of its own: it calls the C ABI compiled dynamic code calls (`jsrt_get_prop` with a per-site
  inline cache, `jsrt_call_at`, `jsrt_op_add`, …). An instruction that touches a property owns an
  IC slot in its function's IC table, the same `JSRTIC` compiled code uses.

**As built (T14.2).** `src/compile.zig` turns Stator Transpiler's tree into `src/bytecode.zig`'s format,
and `src/vm.zig` runs it:

- **A stack machine, not registers.** Each call owns a window of one thread-local value stack:
  three call values, the locals, then the operand stack and activation caches. Every operand a statement pushes is gone
  by the next statement, so a jump never rebalances the stack. The register file above was the
  spike's; a stack machine needed no register allocator, and the window is still one flat array
  the collector scans. The stack is 2^20 values per thread, taken from the page allocator rather
  than the Zig memory core, because the collector needs only the published frames (§4). A
  suspended frame (§5) has to outlive its window, so it is copied into a heap object when it
  suspends.
- **Scopes per function.** A function that contains another function keeps every binding it
  declares in environments (one per scope), because a nested function may capture any of them. A
  function with no nested function keeps them in frame locals. A name resolves at compile time to
  a local, an environment slot some hops out, or the global object.
- **Property ICs.** A named get or set owns a `JSRTIC` in its template's table, as above.
- **Dispatch and compact operations (T70).** A labeled switch specializes each opcode and its
  successor branch. Exception checks follow potentially throwing instructions; numeric fast
  paths and pure moves skip them. Simple parameter initialization, discarded local updates,
  local arithmetic/comparisons and named property reads can use combined instructions. These
  resolve binding slots, not types: mixed values still use the same JS coercion helpers, TDZ
  checks and exception handlers. The baseline JIT accepts the same instructions.
- **TDZ checks.** A read or a write of a `let`, `const` or class binding checks that it is
  initialized, except a local the function has already initialized where the access is
  compiled: a statement runs after the ones before it in its scope, each time the scope is
  entered, and a local is no other function's. A captured variable keeps the check, since a
  function declared later may be called earlier, and so do the bindings of a `switch`, whose
  clauses are entered past the declarations of the clauses before them.
- **Call values.** In functions without nested functions, immutable `this`, `new.target`, home
  and callee values read the activation header directly. Derived constructors retain a mutable
  `this` binding, and captured call values remain in environments. Calls within the interpreter
  reuse the machine pointer; entry from native code obtains the thread's machine normally.
  Ordinary synchronous interpreter calls save their caller in a bounded, per-thread array and
  continue in the same dispatcher. Each saved caller keeps a published `JSRTFrame`; exceptions
  unwind to the caller's call PC, while native callbacks can re-enter with their own root frame.
  Arguments remain in the suspended caller's rooted operand window; saved metadata records their
  count rather than copying an argument slice. Calls with zero through three arguments encode
  that count in their opcode. Constructors, generators, async functions and JIT calls retain their existing entry paths.
  Capacity exhaustion throws a `RangeError`; it does not recurse indefinitely in native code.
- **Integer execution.** Integral literals and non-overflowing integer additions, subtractions,
  increments and decrements use the runtime's existing `Int32` tag. Overflow and mixed doubles
  take the floating-point path; remainder preserves negative zero and exceptional IEEE values.
  Runtime JSON serialization accepts both representations of Number. Two primitive strings concatenate through the runtime without repeating coercions.
- **Combined operations.** Callee/receiver loads, indexed reads from two locals, local returns,
  prefix environment updates and discarded compound assignments can share a bytecode. A local
  `+=` may combine a literal, named property or indexed RHS; comparisons may combine a named
  property read. The old LHS remains rooted through getters and coercions, even if they overwrite
  its binding. Reads retain TDZ checks and coercion order. The JIT lowers the same operations. A numeric result
  immediately followed by a local store or comparison branch can also avoid a second dispatch;
  bytecode PCs and handler ranges remain unchanged.
- **Window preparation.** Templates retain their activation capacity. Small windows reserve at
  least sixteen values and initialize them with fixed vector stores. Only published windows
  are initialized; the unused remainder of the value stack is never scanned as roots.
  Templates record the initial consecutive argument-to-local moves. Those run when the window
  opens; defaults, duplicate bindings and later parameter operations remain ordinary bytecode.
- **Primitive stores.** Updating a cached property or dense array slot skips the GC write barrier
  only when neither its old value nor its new value is a reference. Reference replacement,
  insertion and removal still execute the existing barrier.
- **Activation caches.** String literals are allocated lazily once per activation. A direct
  array method call can reuse its bound method while the receiver is unchanged and has no own
  named properties. Overrides, accessors and receiver changes take normal lookup; a property
  read that exposes the method value does not use this cache. Both strings and receiver/method
  pairs live in the published GC frame, never unrooted template fields. Suspension drops these
  caches and recreates them on demand after resume. They can retain values until frame exit.
- **Globals.** `src/builtins.zig` builds the global object. Where the runtime already has a
  builtin (Map, Date, JSON, Math) the global names it. The rest are Zig natives over the
  runtime's helpers: the error constructors, `Object`'s reflection, `Symbol`, `Function.prototype`'s
  `call`/`apply`/`bind`. `bind` builds the runtime's bound function (`docs/VALUE.md` §4.16), so
  compiled and interpreted code construct and test `instanceof` through each other's. `Array.prototype` and `String.prototype` hold forwarders to the runtime's
  method tables, so `Array.prototype.map.call(arrayLike, f)` works. An array-like receiver is
  copied into an array first, so a method that writes to its receiver (`push`, `splice`, …) throws
  a `TypeError` on a non-array instead of writing to a copy.
- **What it refuses.** A construct the compiler does not take yet is reported as unsupported
  before anything runs: modules and `import()`, `with`, BigInt, `using`, computed class field
  names, decorators, `#x in o`, and `super` outside a call or a member.

## 3. Direct `eval`, indirect `eval`, and scopes

- **Which calls are direct.** A call `eval(…)` whose callee is the identifier `eval` with no
  declaration of that name in scope (ECMA-262 §13.3.6.1). Everything else that reaches the global
  `eval` function is indirect: `(0, eval)(s)`, `globalThis.eval(s)`, `const e = eval; e(s)`.
- **What a direct `eval` sees.** Every binding visible at the call, in every enclosing function.
  The frontend marks each such binding "eval-visible", and lowering stores it in a closure cell,
  exactly as a captured binding is stored, whatever its type: an `eval` can write any value, so a
  typed binding visible to it becomes a dynamic one. The call site passes a scope descriptor: a
  static table of `(name, cell)` pairs per scope, chained outward to the module scope. Functions
  with no direct `eval` keep today's layout, so their code does not change.
- **What an indirect `eval` sees.** The global scope only: `globalThis` properties and the
  global declarative bindings (ECMA-262 §19.2.1.1). Module-level bindings of a module are not
  global and stay invisible, as in Node.
- **`var` in eval code.** ES modules are strict, and so is every direct `eval` inside one: its
  `var` and function declarations live in a fresh environment and vanish when it returns. That is
  every `js`-mode file today. Sloppy code exists only in CommonJS that the bundler wraps under
  `--node`; there a direct `eval`'s `var` is added to the caller's variable environment, which the
  scope descriptor models as one dynamic object per function, consulted after the static cells.
  T14.3 lands the strict case; the sloppy case lands with it only if a bundled-CommonJS fixture
  needs it, and otherwise stays `STA1206` until one does.
- **`new Function(p…, body)`** parses `p…` and `body` as one function and creates it in the
  global scope, like an indirect `eval`.

**As built (T14.3).** Only the strict case exists. `STA1206` now means only a direct `eval` in
sloppy code: a CommonJS file outside every "use strict" prologue and class body (plan-notes 406).

- **The gate** accepts `eval` and `Function` in `js` mode, as a callee, as a value, and as
  `globalThis.eval` / `globalThis.Function`. `ts` mode still refuses them (`STA1101`, `STA1103`).
- **The frontend** (`seedDirectEvalBindings` in `src/frontend/program.ts`, over
  `evalVisibleDeclarations` in `src/frontend/types.ts`) marks every `const`, `let`, `var` and
  parameter visible at a direct `eval` dynamic, so it is Unknown wherever it is read.
  `src/lower/captures.ts` puts each of them in its owner's environment, even when the `eval` is in
  the same function, and a loop whose per-iteration bindings an `eval` sees gets a fresh
  environment per iteration. A `for…of` binding of a typed element is copied into a dynamic one.
- **Two HIR nodes** (docs/HIR.md): `interpret-global` is `eval` or `Function` as a value, and
  `direct-eval` holds the call's receiver, its arguments and the table of visible bindings.
- **The emitter** turns `direct-eval` into `jsrt_interp_eval_direct(source, this, n, table)`.
  The table is a compound literal of `JSRTEvalBinding { name, &cell, constant }`, one row per
  binding, inner names shadowing outer ones. The eval code reads and writes the caller's cells
  through it, and a closure the eval code makes keeps them.
- **What a direct `eval` does not see yet.** Imports, function declarations and classes are not
  in the table, so the eval code reads them as globals; bind one to a `const` first. `this` is the
  caller's only in a non-arrow function that binds a receiver, and `undefined` otherwise. A
  spread call `eval(...xs)` is indirect. TDZ is not checked for an eval-visible binding: the
  table's cell holds `undefined` before its declaration runs.

## 4. The boundary with compiled code

- **Calls, compiled → interpreted.** An interpreted function is an ordinary `JSRTClosure` whose
  `fn` is one trampoline (`trampoline` in `packages/engine/src/vm.zig`) and whose `env` points at the function's template
  and captured cells. `jsrt_call`, `jsrt_construct`, `typeof`, `.length` (from `arity`) and
  `.name` work on it unchanged. `has_receiver` is set for a function that reads `this`.
- **Calls, interpreted → compiled.** The VM calls `jsrt_call_at`, `jsrt_call_with_this` and
  `jsrt_construct`, so a compiled callee cannot tell who called it.
- **Exceptions.** The runtime has no `setjmp`: a throw sets the pending exception and returns, and
  generated C checks `jsrt_pending()` after every call and jumps to its landing pad. The VM does
  the same after every instruction that can run user code, and on a pending exception it unwinds
  to the innermost handler in its own handler table or returns to its caller with the exception
  still pending. Compiled frames pop through their own pads (`JSRT_FRAME` discipline unchanged),
  and no frame of either kind is skipped.
- **GC roots.** Each interpreted call publishes its window of the value stack (§2, as built) as a
  `JSRTFrame`, so the collector traces locals and operands exactly like a compiled function's
  `JSRT_FRAME`. Environments are GC objects reachable from the closures that capture them.
  The bytecode compiler owns every template until the root is returned. A failed
  compilation releases all its templates, including completed children, bytecode, literal
  bytes and IC tables. Interned names remain with the shape table. No native code has
  been generated at this point. A published script that has no function in it, such as most
  `eval` strings, is released when it ends, native code included. One that has a function stays
  for the life of the process: a closure the code made may still point at it, and nothing tracks
  which ones do. A program that makes functions from new strings in a loop grows
  ([[ENGINE#3.1. How long bytecode and native code live]]).
- **`this`, `new.target`, `arguments`.** `this` is the receiver slot of the call convention
  (`has_receiver`), `undefined` in strict code without one. `new.target` is passed by the construct
  path (`jsrt_construct` → the trampoline's construct entry) and is `undefined` on a plain call.
  `arguments` is materialized only by a function that names it: a strict-mode unmapped arguments
  object built from `argv`; the mapped (sloppy) form follows §3's sloppy case.

## 5. Async functions and generators

A bytecode frame is a heap object, so suspending is saving the program counter, nothing else.
The interpreter uses the runtime's existing machinery, with no second event loop:

- **`async` / `await`**: an interpreted async function starts with `jsrt_async_start`, whose
  `JSRTResume` is one VM entry that re-enters the saved frame; `await` is `jsrt_await`, and
  completion is `jsrt_async_return` / `jsrt_async_throw`. Reactions run on the runtime's microtask
  queue (Task 4.6), interleaved with compiled code's.
- **Generators**: the generator object is the runtime's (Phase 5 step 8), with the VM's resume
  entry as its resume point; `return(v)` and `throw(e)` use the same injection protocol, routed
  through the frame's `finally` handlers.
- **`for await` and async generators** compose the two.

**As built (T14.4).** `src/vm.zig`'s suspension section:

- **Saving a frame.** `yield`, `await` and `gen_start` (the point after a generator's parameters
  are bound) copy the window's used part (call values, locals, operands) into a state
  environment, with the program counter, the operand depth and why it stopped. The state is an
  always-dirty `JSRTEnv`, so the collector traces it without write barriers. Resuming copies the
  window back and pushes what was sent: a `yield` pushes the value and the inject mode, which the
  code after it dispatches on (`throw(e)` throws there, `return(v)` drops the operands and returns
  through every `finally`); an `await` pushes the settled value or throws the rejection at the
  `await`. The environment slot that `save_env` fills for a handler is boxed as an object, so a
  saved copy of it keeps the environment alive.
- **Generators** are the runtime's generator objects, with `genResume` as the resume function.
  Their methods live on `%GeneratorPrototype%` in `src/builtins.zig`. `return` and `throw` on a
  generator that never started are the runtime's.
- **Async functions** start with `jsrt_async_start`, and every `await` is `jsrt_await`.
- **Async generators** are the runtime's generator object as well. Its resume function is a stub
  that throws, which is how the VM tells an async generator from a sync one. The request queue of
  §27.6.3 (`next`/`return`/`throw`, each answered by a promise) lives in a control environment
  next to the state, and `await` inside one subscribes to the promise directly.
- **`yield*`** steps the inner iterator one op at a time (`delegate`; `async_delegate` and
  `async_delegate_step` in an async generator, whose inner results are awaited). The result
  object a sync `yield*` yields is a fresh one, not the inner iterator's own.
- **`for await`** gets an async iterator record (`get_async_iterator`), which wraps a sync
  iterator per §27.1.6. A `break`, `return` or throw out of the loop awaits the iterator's
  `return()`.
- **Not taken:** a thenable that is not a promise is not adopted by `await`. A promise rejected
  with nothing awaiting it stops the program with `STA2005`, which is the runtime's rule for
  compiled code too.

## 6. Which `not-yet` codes the interpreter takes

| Code                                                                        | Construct                                                          | Owner after Phase 14                                                                  |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `STA1206`                                                                   | a direct `eval` in sloppy (CommonJS) code, since T14.3 narrowed it | the interpreter, with §3's sloppy case                                                |
| `STA1201`                                                                   | generator methods, async generators, `for await`                   | the interpreter (T14.4), by interpreting the enclosing function                       |
| `STA1202`                                                                   | `arguments` in `js` mode                                           | the interpreter (T14.4), same route                                                   |
| `STA1214`                                                                   | subset-boundary constructs, `js` mode only                         | the interpreter (T14.4), construct by construct; each one flips its decision tests    |
| `STA1203`                                                                   | `Proxy`                                                            | stays: it needs an exotic-object hook in the runtime's object model, not an evaluator |
| `STA1204`                                                                   | prototype mutation                                                 | stays: shape and IC invalidation in the runtime                                       |
| `STA1205`                                                                   | `delete` on a fixed-shape object                                   | stays: dictionary mode in the runtime                                                 |
| `STA1207`                                                                   | `import()` with a computed specifier                               | stays: runtime module resolution                                                      |
| `STA1210`, `STA1211`, `STA1213`, `STA1215`, `STA1216`, `STA1219`, `STA1220` | builtins, BigInt, ICU, FFI library output                          | stay: library or toolchain work, not evaluation                                       |

"By interpreting the enclosing function" is the general fallback: in `js` mode, a function whose
body holds a construct the interpreter takes is lowered to an `Interpret` node carrying the
function's source span, and its captured bindings cross as §3's scope descriptor. `ts` mode never
does this. No diagnostic code is allocated by T14.0. T14.3 left the sloppy `var` case of §3 out and
kept `STA1206` for it rather than allocating a new code. T14.4 has so far landed the evaluator for
the first three rows. The compiler does not yet lower their functions to `Interpret` nodes, so
the codes still stand and their decision tests are unchanged.

## 7. QuickJS-NG (Phase 8) after this

Phase 8's QuickJS-NG interpreter tier stays as planned, behind its own gate (it is not built:
only `libregexp`, `libunicode` and `cutils` are vendored today), and no `--interpreter` flag is
added before there is something to compare. The question is answered by numbers, once T14.2 runs
the §8 Test262 slice: QuickJS-NG is retired if the interpreter passes at least 95% of what
QuickJS-NG passes on the same slice and the binary delta of a program with one `eval` is smaller;
otherwise it stays behind `--interpreter=stator|quickjs`, defaulting to `stator`. Either answer
goes to plan-notes with both numbers.

**Measured at T14.2** (plan-notes 403): QuickJS-NG v0.16.2 passes 23,134 of the 23,726 tests in
`test/language/` at the pin. The interpreter passes 8,105, which is 35.0% of that. The binary
delta of a program with one `eval` is 394,832 bytes for the interpreter (`ReleaseSmall`, stripped)
and 979,888 bytes for QuickJS-NG. The size condition holds and the pass condition does not, so
QuickJS-NG is not retired. 8,817 tests stop at a construct the compiler refuses. Generators and
async functions are 15,283 of those 16,946 refused runs (a test runs once per mode), so the
question is measured again after T14.4.

**Measured at T14.4** (plan-notes 408): the interpreter passes 14,638 of the 23,726 tests, which
is 63.3% of QuickJS-NG's 23,134. The pass condition still fails, whatever the size delta, so
QuickJS-NG is not retired. Most of the 1,280 tests that still stop at a refused construct use
`import()`, computed field names or BigInt.

## 8. Oracle

- **Test262** (Task 6.1, `packages/tests/test262/pin.json`): a second runner mode runs each test
  through the interpreter. The host is a compiled `js` program, `test262/host.ts` (built with
  `--mode=js --node`), that hands the composed test to an indirect `eval`. So every test executes
  in the interpreter, and the harness's `$262` (`global`, `evalScript`, `gc`) and `print` are
  compiled code installed on the interpreter's global object. The pass rate is a column of its
  own in the Task 6.3 dashboard. `pnpm run test262:interp-exec` compiles the host and runs
  `test262/exec.zig`, which runs the host once per test and mode its flags ask for, each in a
  process of its own with a 10 s timeout. It ratchets the pass counts per directory in
  `packages/engine/test262-exec.json`, and `bench:record` sums that file into the dashboard.
  It needs `pnpm run runtime` first. Module tests are not run, because the interpreter has no
  module goal yet, and they count as failures.
- **Differential fuzzing** (Task 6.2): the fuzzer's programs also run as `eval` strings, against
  the pinned Node.
- **Golden fixtures** (`packages/tests/golden/js/eval_*`): byte-for-byte against Node.

## 9. Where the code lives

| Package                                       | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Must not                                     |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `packages/engine` (Zig)                       | the parser front (`src/parse.zig`, T14.1); the C ABI generated code and the runtime call (`src/capi.zig`: `jsrt_interp_global`, which answers `eval` and `Function` as values, and `jsrt_interp_eval_direct`); the bytecode format, compiler and VM (`src/bytecode.zig`, `src/compile.zig`, `src/vm.zig`, T14.2); the global object (`src/builtins.zig`); the Test262 parse and execution drivers (`test262/parse.zig`, `test262/exec.zig`) and the execution driver's compiled host (`test262/host.ts`); the baseline JIT and `stator-engine` (`src/jit/`, `src/engine.zig`, `src/cli.zig`; `docs/ENGINE.md`). It is built into `libjsrt_interp.a` and imports Stator Transpiler's parser as a module rooted at `src/erase.zig`, whose type erasure the CLI uses for TypeScript input | hold its own value model, object model or GC |
| `packages/transpiler` (Stator Transpiler)             | the parser                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | know the interpreter exists                  |
| `packages/compiler` (and plan/T41's Zig port) | the `interpret-global` and `direct-eval` HIR nodes, the eval-visible cells and binding tables of §3, and linking `libjsrt_interp.a` only when generated C includes `jsrt_interp.h` (T14.3)                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | interpret anything at compile time           |
| `packages/runtime`                            | the C ABI the VM calls                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | grow a second dispatch path                  |

A binary without an `Interpret` node does not link `libjsrt_interp.a`, so its size is
byte-identical to before; every `ts`-mode binary is in that set. At T14.3, 18 golden fixtures
(10 `js`, 8 `ts`) built byte-identical before and after (plan-notes 406).
