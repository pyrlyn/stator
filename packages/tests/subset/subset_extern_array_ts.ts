// @mode: ts
// @verdict: error
// @code: STA1116
// SUBSET.md: FFI — A managed array has no C buffer layout.
/// <reference path="./helper_extern_array.d.ts" />

console.log(cTakeArray([1, 2, 3]));
export {};
