// BigInt() conversions: large integer doubles (>= 2^64), arbitrary-precision decimal and radix
// strings, booleans, and TypeError / SyntaxError / RangeError for invalid inputs.
console.log(BigInt(2 ** 64).toString());
console.log(BigInt(1e20).toString());
console.log(BigInt(-1e20).toString());
console.log(BigInt('9007199254740993').toString());
console.log(BigInt('123456789012345678901234567890').toString());
console.log(BigInt('  -42  ').toString());
console.log(BigInt('').toString());
console.log(BigInt('   ').toString());
console.log(BigInt('0xff').toString());
console.log(BigInt('0o77').toString());
console.log(BigInt('0b1010').toString());
console.log(BigInt(true).toString(), BigInt(false).toString());

for (const fn of [
  () => BigInt(undefined),
  () => BigInt(null),
  () => BigInt('not-a-num'),
  () => BigInt('-0x10'),
  () => BigInt(1.5),
  () => BigInt(NaN),
]) {
  try {
    console.log('UNEXPECTED', fn().toString());
  } catch (e) {
    console.log(e.name);
  }
}
