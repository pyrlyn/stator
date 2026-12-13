// BigInt multiply, divide, remainder and exponentiate (§6.1.6.2) on typed bindings.
const a: bigint = 2n ** 64n;
const b: bigint = -7n;
console.log(`${a * 3n} ${a / 7n} ${a % 7n} ${b / 2n} ${b % 2n} ${b * b}`);
let x: bigint = 5n;
x *= 4n;
x /= 3n;
x **= 3n;
console.log(`${x} ${-x}`);
try {
  const zero: bigint = 0n;
  console.log(`${a / zero}`);
} catch (e) {
  console.log(`${e instanceof RangeError}`);
}
