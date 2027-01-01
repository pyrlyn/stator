// @mode: js
// @verdict: not-yet
// @code: STA1202
// SUBSET.md: arguments binding -- an arrow reads the enclosing call's arguments, not its own

function first() {
  return ((other) => [arguments[0], other])(2);
}
export { first };
