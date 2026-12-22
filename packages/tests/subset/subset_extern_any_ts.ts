// @mode: ts
// @verdict: error
// @code: STA1114
// SUBSET.md: FFI — An explicit any cannot cross the C ABI.
/// <reference path="./helper_extern_any.d.ts" />

console.log(cTakeAny(1));
export {};
