// Issue #388: assign and call methods on ordinary object literals through the overflow table.
const box = { n: 1 };
box.valueOf = function () { return this.n; };
console.log(box.valueOf());
