// The first item to settle decides, whatever its position and whether it fulfills or rejects.
void Promise.race([Promise.resolve(1)]).then((n) => console.log(n));
console.log(await Promise.race([new Promise(() => {}), Promise.resolve('second'), 'third']));
console.log(await Promise.race(['plain', Promise.resolve('promise')]));

let settleEarly;
let settleLate;
const late = new Promise((_, reject) => (settleLate = reject));
const early = new Promise((resolve) => (settleEarly = resolve));
const race = Promise.race([late, early]);
settleEarly('early');
settleLate(new Error('late'));
console.log(await race, race instanceof Promise);

try {
  await Promise.race([Promise.reject(new Error('first')), Promise.resolve('unused')]);
} catch (error) {
  console.log(error.message);
}

// A loser that rejects later is not an unhandled rejection.
let settleLoser;
const loser = new Promise((_, reject) => (settleLoser = reject));
console.log(await Promise.race([loser, 'winner']));
settleLoser('ignored');
await 0;

// Any iterable, in order, with every item subscribed before the next one is asked for.
function* items() {
  console.log('open');
  yield Promise.resolve('a').then((v) => v + '!');
  console.log('between');
  yield Promise.resolve('b');
  console.log('end');
}
const fromGenerator = Promise.race(items());
console.log('returned');
console.log(await fromGenerator);
console.log(await Promise.race(new Set([3, 2])), await Promise.race('xyz'));
console.log(await Promise.race(new Map([['key', 4]])));

// A failed walk rejects at once, before the reaction of an item that has already settled.
function* broken() {
  yield Promise.reject(new Error('handled'));
  throw new Error('step');
}
try {
  await Promise.race(broken());
} catch (error) {
  console.log(error.message);
}
const next = { [Symbol.iterator]: () => ({ next: () => 3 }) };
for (const bad of [undefined, null, 7, {}, next]) {
  try {
    await Promise.race(bad);
  } catch (error) {
    console.log(error instanceof TypeError);
  }
}

// An empty input never settles.
let settled = false;
Promise.race([]).then(
  () => (settled = true),
  () => (settled = true),
);
for (let i = 0; i < 5; i++) await 0;
console.log('empty settled:', settled);

// The order of the reactions against plain promise jobs.
const log = [];
const jobs = Promise.resolve();
const first = Promise.race([Promise.resolve('race')]).then((v) => log.push(v));
const plain = jobs
  .then(() => log.push('job 1'))
  .then(() => log.push('job 2'))
  .then(() => log.push('job 3'));
await first;
await plain;
console.log(log);
