// An object literal's method is an own enumerable property (ECMA-262 §13.2.5.5), so every
// reflective walk lists it in written order; a class method lives on the prototype and stays out.
const o = { a: 1, hi() { return this.a; } };
console.log(Object.keys(o));
console.log(Object.values(o).length, Object.entries(o).length);
console.log(Object.getOwnPropertyNames(o));
console.log(JSON.stringify(o));
for (const key in o) console.log("in", key);
console.log(Object.hasOwn(o, "hi"), "hi" in o);
console.log(o);
console.log(Object.entries({ a: 1, f() {} }));
console.log(Object.assign({}, { q: 1, r() { return 7; } }));

function counter(start) {
  let n = start;
  return { label: "c", inc() { n += 1; return n; }, get() { return n; } };
}
const k = counter(1);
k.inc();
console.log(Object.keys(k), k.get(), k);

class C {
  #p = 1;
  x = 2;
  m() { return this.x + this.#p; }
}
const c = new C();
console.log(Object.keys(c), c, Object.hasOwn(c, "m"), { ...c }, c.m());
