// @mode: ts
// @verdict: error
// @code: STA1120
// SUBSET.md: FFI — The C ABI requires fixed arity.
/// <reference path="./helper_extern_varargs.d.ts" />

console.log(cSum(1, 2, 3));
export {};
