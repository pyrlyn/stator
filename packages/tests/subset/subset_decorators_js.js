// @mode: js
// @verdict: error
// @code: STA1112
// SUBSET.md: Decorators

function dec() {}
@dec
class C {
  x = 42;
}
export { C };
