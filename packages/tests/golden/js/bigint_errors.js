// BigInt(x) names the value it refuses, converts an object through ToPrimitive first, and
// JSON.stringify refuses a BigInt at any depth.
const attempt = (run) => {
  try {
    console.log('ok', run());
  } catch (error) {
    console.log(error.name, '|', error.message);
  }
};

for (const number of [1.5, NaN, Infinity, -Infinity, -0.1, 1e-7, -0, 1e21]) {
  attempt(() => BigInt(number));
}
for (const text of ['x', '1.5', ' x ', '-', '0x', '-0x1', '0b102', '1n', 'a😀', ' 12 ', '']) {
  attempt(() => BigInt(text));
}
for (const other of [undefined, null, Symbol('s'), Symbol(), true]) {
  attempt(() => BigInt(other));
}

attempt(() => BigInt({}));
attempt(() => BigInt([7]));
attempt(() => BigInt([1, 2]));
attempt(() => BigInt(new Date(5)));
attempt(() => BigInt({ valueOf: () => 1.5 }));
attempt(() => BigInt({ valueOf: () => ({}), toString: () => '9' }));
attempt(() =>
  BigInt({
    valueOf() {
      throw new RangeError('from valueOf');
    },
  }),
);

attempt(() => JSON.stringify(1n));
attempt(() => JSON.stringify([1, 2n]));
attempt(() => JSON.stringify({ a: [{ b: 3n }] }));
// The walk stops there: a later getter does not run.
attempt(() =>
  JSON.stringify({
    first: 1n,
    get second() {
      console.log('unexpected');
      return 2;
    },
  }),
);
