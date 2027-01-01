// A closure keeps the binding it names, however the binding was declared: in a pattern, as a
// `catch` variable, or read through the shorthand `{ name }`. Each iteration of a loop has its own.
const show = (label, closures) => console.log(label, closures.map((f) => f()).join(' '));

const ofHeader = [];
for (const [key, { value }] of [
  ['a', { value: 1 }],
  ['b', { value: 2 }],
]) {
  ofHeader.push(() => key + value);
}
show('for-of header', ofHeader);

const forHeader = [];
for (let [i, n] = [0, 3]; i < n; i++) {
  forHeader.push(() => i);
}
show('for header', forHeader);

const body = [];
let turn = 0;
while (turn < 3) {
  const [first] = [turn];
  let { second } = { second: turn };
  second += 10;
  body.push(() => first + second);
  turn++;
}
show('loop body', body);

const nested = [];
for (const [x] of [[1], [2]]) {
  for (const { y } of [{ y: 5 }, { y: 7 }]) {
    nested.push(() => x * 10 + y);
  }
}
show('nested loops', nested);

const caught = [];
const error = 'outer';
for (let i = 0; i < 2; i++) {
  try {
    throw i;
  } catch (error) {
    caught.push(() => error);
  }
  try {
    throw { code: i + 5 };
  } catch ({ code }) {
    caught.push(() => code);
  }
}
caught.push(() => error);
show('catch', caught);

const shorthand = [];
for (const [id] of [['p'], ['q']]) {
  shorthand.push(() => ({ id }).id);
}
show('shorthand', shorthand);

function parameters({ a, b: [c, d = 4], ...rest }, [e] = [5]) {
  return () => [a, c, d, Object.keys(rest).length, e].join();
}
console.log(parameters({ a: 1, b: [3], x: 0, y: 0 })(), parameters({ a: 1, b: [2, 3] }, [9])());

function counter() {
  let { count } = { count: 0 };
  return { up: () => ++count, read: () => ({ count }) };
}
const one = counter();
const two = counter();
one.up();
one.up();
console.log(one.read().count, two.read().count);

function shadowed() {
  const { name } = { name: 'outer' };
  const reads = [() => name];
  {
    const [name] = ['inner'];
    reads.push(() => name);
  }
  try {
    throw { name: 'caught' };
  } catch ({ name }) {
    reads.push(() => name);
  }
  reads.push(() => name);
  return reads;
}
show('shadowed', shadowed());

class Box {
  constructor({ size }) {
    this.size = () => size;
  }
  plus([more]) {
    return () => this.size() + more;
  }
}
console.log(new Box({ size: 2 }).plus([3])());

function* each(pairs) {
  for (const [left, right] of pairs) {
    yield () => left + right;
  }
}
show('generator', [...each([
  [1, 2],
  [3, 4],
])]);

async function later(items) {
  const closures = [];
  for (const { id } of items) {
    await null;
    closures.push(() => id);
  }
  return closures;
}
void later([{ id: 'm' }, { id: 'n' }]).then((closures) => show('async', closures));
