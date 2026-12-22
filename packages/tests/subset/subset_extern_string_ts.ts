// @mode: ts
// @verdict: error
// @code: STA1118
// SUBSET.md: FFI — A bare string needs an explicit CString ownership convention.
/// <reference path="./helper_extern_string.d.ts" />

console.log(cTakeString("hello"));
export {};
