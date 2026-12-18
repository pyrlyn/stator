// @mode: js
// @verdict: static
// SUBSET.md: Object literals with static keys

const o = { a: 1, hi() { return this.a; } };
console.log(Object.keys(o), o);
