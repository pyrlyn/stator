// @mode: js
// @verdict: dynamic
// SUBSET.md: delete on a dynamic-shape property

// A literal some `delete` removes a member from is a dynamic shape from the start.
const o = { a: 1, b: 2 };
delete o.a;
console.log(o.b);
