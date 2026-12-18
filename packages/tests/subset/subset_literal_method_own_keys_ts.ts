// @mode: ts
// @verdict: static
// SUBSET.md: Object literals with static keys

const o = { a: 1, hi(): number { return this.a; } };
console.log(Object.keys(o), o);
