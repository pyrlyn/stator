// @mode: ts
// @verdict: error
// @code: STA1115
// SUBSET.md: FFI — A structural object has no C layout.
/// <reference path="./helper_extern_object.d.ts" />

console.log(cTakeObject({ x: 1 }));
export {};
