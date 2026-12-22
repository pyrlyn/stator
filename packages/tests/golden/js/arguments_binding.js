// Issue #392: the arguments object in a non-arrow function.
function count() {
  return arguments.length;
}
console.log(count(1, 2, 3));

function first() {
  return arguments[0];
}
console.log(first(7, 8));

function indexed(key) {
  const uint32Limit = 4294967296;
  console.log(arguments[key], arguments[0.5], arguments[-1], arguments[uint32Limit]);
}
indexed("1", 77);
indexed("01", 77);
indexed(-0, 77);
indexed(Number.NaN, 77);
indexed(Infinity, 77);

function withReceiver() {
  const uint32Max = 4294967295;
  console.log(this.id, arguments[0], arguments[uint32Max]);
}
withReceiver.call({ id: "receiver" }, 21);

function missing() {
  return arguments[0] === undefined;
}
function invoke(left, right) {
  console.log(count(), missing(), left, right);
}
invoke(7, 8);
console.log(count(), missing());
