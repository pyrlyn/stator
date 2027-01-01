// @mode: ts
// @verdict: static
// SUBSET.md: Method overriding and super.method()
// A class declared inside a function builds its method table per evaluation, because its methods may
// capture (docs/VALUE.md §4.26).

export function f(k: number): number {
  class Base {
    m(): number {
      return k;
    }
  }
  class Derived extends Base {
    override m(): number {
      return k + 1;
    }
  }
  return new Derived().m();
}
