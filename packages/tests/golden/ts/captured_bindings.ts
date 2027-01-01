// A closure keeps the binding it names, however the binding was declared: in a pattern, as a
// `catch` variable, or read through the shorthand `{ name }`. Each iteration of a loop has its own.
const numbers: (() => number)[] = [];
for (const value of [1, 2, 3]) {
  const { a, inner: { c } } = { a: value, inner: { c: value * 10 } };
  numbers.push(() => a + c);
}
console.log(numbers.map((f) => f()).join(' '));

const points: (() => { id: number })[] = [];
for (let id = 0; id < 3; id++) {
  points.push(() => ({ id }));
}
console.log(points.map((f) => f().id).join(' '));

const caught: (() => string)[] = [];
for (const word of ['x', 'y']) {
  try {
    throw new Error(word);
  } catch (error) {
    caught.push(() => (error instanceof Error ? error.message : 'none'));
  }
}
console.log(caught.map((f) => f()).join(' '));

function sum({ left, right = 2 }: { left: number; right?: number }): () => number {
  return () => left + right;
}
console.log(sum({ left: 1 })(), sum({ left: 1, right: 5 })());

function counter(): { up: () => number; read: () => number } {
  let { count } = { count: 0 };
  return {
    up: () => {
      count += 1;
      return count;
    },
    read: () => count,
  };
}
const one = counter();
const two = counter();
one.up();
one.up();
console.log(one.read(), two.read());
