/** @type {{ f: (x: number) => number }[]} */
const a = [];
function g() { console.log('g ran'); return 1; }
try { a[5].f(g()); } catch (e) { console.log(e instanceof TypeError); }
