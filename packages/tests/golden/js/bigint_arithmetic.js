// BigInt multiply, divide, remainder and exponentiate (§6.1.6.2), negative values and their
// printed form; `/` truncates toward zero and `%` takes the dividend's sign.
const a = 2n ** 64n;
console.log(a, a * 3n, a / 7n, a % 7n);
console.log(-7n / 2n, -7n % 2n, 7n % -2n, 5n - 7n, [-3n], { b: -1n });
console.log(String(123456789012345678901234567890n * 987654321098765432109876543210n));
console.log((-2n) ** 3n, 0n ** 0n, (-1n) ** 101n, 1n ** 1000n, 10n ** 30n / 7n, 10n ** 30n % 7n);
let x = 5n;
x *= 4n;
x /= 3n;
x %= 4n;
x **= 5n;
console.log(x, `${-x}`);
for (const f of [() => 1n / 0n, () => 1n % 0n, () => 2n ** -1n, () => 2n ** (2n ** 40n)]) {
  try {
    f();
  } catch (e) {
    console.log(e instanceof RangeError, e.message);
  }
}
