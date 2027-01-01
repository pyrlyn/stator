// A name nothing declares that TypeScript recognizes as some library's: the browser's, jQuery's, a
// test runner's. Its hint does not change the answer, which is the one for any undeclared name:
// `typeof` is "undefined" and a read is a catchable ReferenceError.
console.log(typeof document, typeof window);
console.log(typeof $, typeof jQuery);
console.log(typeof describe, typeof it, typeof suite);
console.log(typeof Bun, typeof Deno);

// The guard libraries put in front of their browser half.
const target = typeof document !== 'undefined' ? document.body : 'no browser';
console.log(target);
if (typeof window === 'undefined' || !window.document) {
  console.log('not in a browser');
}

for (const read of [
  () => document.title,
  () => $('#app'),
  () => describe('suite', () => {}),
  () => Bun.version,
]) {
  try {
    read();
  } catch (e) {
    console.log(e instanceof ReferenceError, e.message);
  }
}

// The other two places the checker words the refusal its own way: a shorthand property, and a bare
// name that the enclosing class has as a member.
try {
  console.log({ kept: 1, missing });
} catch (e) {
  console.log(e.name, e.message);
}
const present = 2;
console.log({ kept: 1, present });
class Box {
  static made = 1;
  constructor() {
    this.size = 3;
  }
  read() {
    return size;
  }
  count() {
    return made;
  }
  probe() {
    return typeof size;
  }
}
const box = new Box();
console.log(box.probe(), box.size, Box.made);
for (const read of [() => box.read(), () => box.count()]) {
  try {
    console.log(read());
  } catch (e) {
    console.log(e.name, e.message);
  }
}
