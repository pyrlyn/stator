// @mode: js
// @verdict: static
// SUBSET.md: FFI — The borrowed handle flows from open to query and close.
/// <reference path="./helper_extern_ptrret.d.ts" />

const h = extOpenDb("app.db");
console.log(extQuery(h));
extClose(h);
