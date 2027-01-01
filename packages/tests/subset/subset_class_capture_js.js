// @mode: js
// @verdict: dynamic
// SUBSET.md: Class declarations — a method of a class declared inside a function captures.

export function f(k) {
  class Box {
    m() {
      return k;
    }
  }
  return new Box().m();
}
