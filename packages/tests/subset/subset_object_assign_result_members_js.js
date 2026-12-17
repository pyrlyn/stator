// @mode: js
// @verdict: dynamic
// SUBSET.md: `Object.assign`

const src = { n: 2, r() { return this.n * 10; } };
const copy = Object.assign({}, src);
console.log(copy.q, copy.r());
