// @mode: js
// @verdict: not-yet
// @code: STA1202
// SUBSET.md: arguments binding -- the object itself: spread, iterated, passed on, written

function copy() {
  return [...arguments];
}
function sum() {
  let total = 0;
  for (const value of arguments) {
    total += value;
  }
  return total;
}
function keep() {
  const all = arguments;
  return all;
}
function write() {
  arguments[0] = 1;
}
export { copy, sum, keep, write };
