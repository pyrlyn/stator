// The result of Object.assign / Object.create / Object.fromEntries is a dynamic-shape object whatever
// type the checker gives it, and an object literal's method can run on such a copy or heir: field
// reads and writes there go by name. Each case below read or wrote a slot the object does not have.
const t = Object.assign({}, { q: 1 });
console.log(t.q);
const u = Object.assign({}, { q: 1, r() { return 7; } });
console.log(u.q, u.r(), u);
const src = { n: 2, r() { return this.n * 10; } };
const copy = Object.assign({}, src);
console.log(copy.r());
const p = Object.create({ n: 2, r() { return this.n; } });
console.log(p.r());
p.n = 5;
console.log(p.r());
const counter = { n: 1, bump() { this.n = this.n + 1; this.n += 10; this.n++; return this.n; } };
const c2 = Object.assign({}, counter);
console.log(c2.bump(), c2.n, counter.n, counter.bump(), counter.n);
let w = { q: 0 };
w = Object.assign({}, { q: 5 });
console.log(w.q);
const e = Object.fromEntries([["a", 1]]);
console.log(e.a);
