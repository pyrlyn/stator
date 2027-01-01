// @mode: js
// @verdict: not-yet
// @code: STA1202
// SUBSET.md: arguments binding -- a parameter default runs before the body

function count(given = arguments.length) {
  return given;
}
export { count };
