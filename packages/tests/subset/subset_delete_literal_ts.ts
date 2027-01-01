// @mode: ts
// @verdict: error
// @code: STA1108
// SUBSET.md: delete on a dynamic-shape property

// A required member: in `ts` mode the literal keeps its fixed layout.
const o = { a: 1, b: 2 };
delete o.a;
console.log(o.b);
