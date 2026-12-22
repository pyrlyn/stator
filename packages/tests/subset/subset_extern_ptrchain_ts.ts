// @mode: ts
// @verdict: static
// SUBSET.md: FFI — The borrowed handle flows from open to query and close.
/// <reference path="./helper_extern_ptrret.d.ts" />

const h: sqlite3 = extOpenDb("app.db" as CString);
console.log(extQuery(h));
extClose(h);
export {};
