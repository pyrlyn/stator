function* numbers(): Generator<Promise<number> | number, void, undefined> {
  yield Promise.resolve(7);
  yield 2;
}
const result: number[] = await Promise.all(numbers());
console.log(result);

const failures = new Set([Promise.reject('first'), Promise.reject('second')]);
try {
  await Promise.all(failures);
} catch (error) {
  console.log(String(error));
}

const empty = Promise.all(new Set<number>()).then(() => console.log('empty'));
const one = Promise.all(new Set([7])).then(() => console.log('one'));
console.log('sync');
await empty;
await one;
