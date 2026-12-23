// @mode: ts
// @verdict: error
// @code: STA1114
// SUBSET.md: FFI — An unknown value cannot cross the C ABI.
/// <reference path="./helper_extern_unknown.d.ts" />

console.log(cTakeUnknown(1));
export {};
