// @mode: js
// @verdict: dynamic
// SUBSET.md: Assignment to a property the object's shape does not declare

// Names inherited from Object.prototype are not own fields; js mode stores overrides in the
// overflow table and resolves calls through the shape table (issue #388).
const box = { n: 1 };
box.valueOf = function () {
  return this.n;
};
console.log(box.valueOf());