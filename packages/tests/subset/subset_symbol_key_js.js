// @mode: js
// @verdict: dynamic
// SUBSET.md: `Symbol()` - a symbol as a property key and its description
const key = Symbol('k');
const o = { a: 1 };
o[key] = 2;
console.log(o[key], key in o, Object.keys(o).length, key.description);
