// @mode: ts
// @verdict: static
// SUBSET.md: Class declarations — a method of a class declared inside a function captures.

export function f(k: number): number {
  class Box {
    m(): number {
      return k;
    }
  }
  return new Box().m();
}
