// @mode: ts
// @verdict: static
// SUBSET.md: FFI — A direct scalar call crosses the unchecked boundary.
/// <reference path="./helper_extern_ffi.d.ts" />

console.log(cAdd(1, 2));
export {};
