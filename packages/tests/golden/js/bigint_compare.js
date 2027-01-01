// BigInts order and compare by value, also beside numbers and text, and two of them add, also when
// nothing says what type they have.
const order = (a, b) => [a < b, a > b, a <= b, a >= b, a == b, a != b].map(Number).join('');

const nine = BigInt('9');
const ten = BigInt('10');
const wide = 2n ** 64n;
console.log(nine < ten, nine > ten, nine <= ten, nine >= ten, -nine < nine, -ten < -nine);
console.log([10n, 9n, -1n, 100n, -20n].sort((a, b) => (a < b ? -1 : 1)));
console.log(wide > 2 ** 64, wide + 1n > 2 ** 64, wide - 1n < 2 ** 64, wide + 1n == 2 ** 64);

for (const [a, b] of [
  [9n, 10n],
  [-3n, -3n],
  [9n, 10],
  [9n, 9],
  [9n, 9.5],
  [-9n, -9.5],
  [0n, -0],
  [10n, '9'],
  [10n, ' 10 '],
  [10n, '0xa'],
  [1n, '1.5'],
  [1n, 'x'],
  [0n, ''],
  [1n, true],
  [0n, false],
  [0n, null],
  [0n, undefined],
  [1n, NaN],
  [wide, Infinity],
  [-wide, -Infinity],
  [wide + 1n, 2 ** 64],
  [5n, { valueOf: () => 6 }],
  [5n, [5]],
]) {
  console.log(order(a, b), order(b, a));
}

const add = (a, b) => {
  try {
    console.log(a + b);
  } catch (error) {
    console.log(error.name, '|', error.message);
  }
};
for (const other of [2n, '2', 2, true, null, undefined, [2], {}]) {
  add(1n, other);
  add(other, 1n);
}
const record = { total: 10n };
record.total += 5n;
console.log(record.total, 5n + record.total);
