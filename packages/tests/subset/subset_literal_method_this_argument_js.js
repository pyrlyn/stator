// @mode: js
// @verdict: dynamic
// SUBSET.md: Object literals with methods

function call(x) {
  return x.hi();
}
console.log(call({ n: 2, hi() { return this.n; } }));
