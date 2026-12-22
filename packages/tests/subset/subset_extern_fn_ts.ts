// @mode: ts
// @verdict: error
// @code: STA1117
// SUBSET.md: FFI — A closure cannot cross the C ABI as a function pointer.
/// <reference path="./helper_extern_fn.d.ts" />

console.log(cTakeFn((x) => x + 1));
export {};
