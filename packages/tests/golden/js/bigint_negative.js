// A negative BigInt used to read its sign byte as a fixed object's property table and crash in
// any string or print context; a BigInt prints as its literal.
console.log(5n - 7n, -2n, [-3n], { b: -1n }, 0n);
console.log(String(-2n), `${-4n}`, (-5n).toString());
