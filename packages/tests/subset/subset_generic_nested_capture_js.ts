// @mode: js
// @verdict: static
// SUBSET.md: Generics — used in the scope that evaluates it, it captures like any nested class.

function f(k: number) {
  class Local<T> {
    readonly v: T;
    constructor(v: T) {
      this.v = v;
    }
    sum(): number {
      return k;
    }
  }
  return new Local<number>(1).sum();
}
console.log(f(1));
