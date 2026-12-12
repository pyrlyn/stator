// @mode: ts
// @verdict: error
// @code: STA1105
// SUBSET.md: arguments binding

function f() {
  const a = arguments[0];
  return a;
}
export { f };
