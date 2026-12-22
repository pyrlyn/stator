function* items() {
  console.log('start');
  yield Promise.resolve(1).then(n => n + 2);
  console.log('between');
  yield 4;
  console.log('end');
}
class Bag {
  [Symbol.iterator]() {
    console.log('open');
    return items();
  }
}
const pending = Promise.all(new Bag());
console.log('returned');
console.log(await pending);
console.log(await Promise.all(new Set([2, 1, 2])));
console.log(await Promise.all('a😀b'));
console.log(await Promise.all(new Map([['key', 4]])));
console.log(await Promise.all(new Uint8Array([8, 9])));
const it = [1, 2, 3].values();
it.next();
console.log(await Promise.all(it), await Promise.all(it));
console.log(await Promise.all(new Set()));

function* broken() {
  try {
    yield Promise.reject('already handled');
    throw new Error('step');
  } finally {
    console.log('finally');
  }
}
const rejected = Promise.all(broken());
console.log('returned rejection');
try {
  await rejected;
} catch (e) {
  console.log(e.message);
}
const invalid = { [Symbol.iterator]() { return { next() { return 3; } }; } };
const missing = { [Symbol.iterator]() { return {}; } };
for (const bad of [null, 7, { length: 0 }, invalid, missing]) {
  const failure = Promise.all(bad);
  try {
    await failure;
  } catch (e) {
    console.log(e instanceof TypeError);
  }
}
