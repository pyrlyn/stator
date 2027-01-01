// @mode: js
// @verdict: dynamic
// SUBSET.md: Method overriding and super.method()

export function f(k) {
  class Base {
    m() {
      return k;
    }
  }
  class Derived extends Base {
    m() {
      return k + 1;
    }
  }
  return new Derived().m();
}
