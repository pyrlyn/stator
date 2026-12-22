// @mode: ts
// @verdict: error
// @code: STA1119
// SUBSET.md: FFI — void is legal only in return position.
/// <reference path="./helper_extern_catchall.d.ts" />

console.log(cTakeVoid(undefined));
export {};
