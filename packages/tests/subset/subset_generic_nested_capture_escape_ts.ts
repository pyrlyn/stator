// @mode: ts
// @verdict: not-yet
// @code: STA1214
// SUBSET.md: Generics — a nested generic class that reads an enclosing variable has a class object
// per evaluation, which only the scope that evaluates the class can name.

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
  const make = () => new Local<number>(1);
  return make().sum();
}
console.log(f(1));
