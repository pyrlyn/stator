// An object literal's method is an own enumerable property (ECMA-262 §13.2.5.5), so every
// reflective walk lists it in written order; a class method lives on the prototype and stays out.
const o = { a: 1, hi(): number { return this.a; } };
console.log(Object.keys(o));
console.log(Object.getOwnPropertyNames(o));
console.log(JSON.stringify(o));
console.log(Object.hasOwn(o, "hi"));
console.log(o);

class C {
  #p = 1;
  x = 2;
  m(): number { return this.x + this.#p; }
}
const c = new C();
console.log(Object.keys(c), c, Object.hasOwn(c, "m"), c.m());
