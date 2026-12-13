// Issue #392: the arguments object in a non-arrow function.
function count() {
  return arguments.length;
}
console.log(count(1, 2, 3));

function first() {
  return arguments[0];
}
console.log(first(7, 8));