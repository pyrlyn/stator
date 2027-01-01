// @mode: js
// @verdict: dynamic
// SUBSET.md: Object.prototype methods -- a class instance inherits `hasOwnProperty` and its
// siblings, which no layout declares, so the read resolves by name at run time.

class C {
  constructor() {
    this.x = 1;
  }
}
const c = new C();
console.log(c.hasOwnProperty('x'), c.toString());
