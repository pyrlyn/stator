// @mode: js
// @verdict: not-yet
// @code: STA1202
// SUBSET.md: arguments binding -- a generator or async body resumes without its call's arguments

function* each() {
  yield arguments.length;
}
async function later() {
  return arguments[0];
}
export { each, later };
