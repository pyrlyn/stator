class Cursor {
  constructor() {
    this.i = 0;
  }
  next() {
    this.i++;
    console.log('next', this.i);
    return { done: this.i > 2, value: this.i };
  }
}
class Sequence {
  [Symbol.iterator]() {
    return new Cursor();
  }
}
console.log(await Promise.all(new Sequence()));
class Bad {
  [Symbol.iterator]() {
    throw new Error('open');
  }
}
const p = Promise.all(new Bad());
console.log('after');
try {
  await p;
} catch (e) {
  console.log(e.message);
}
const input = {
  [Symbol.iterator]() {
    let n = 0;
    return { next() { return { value: n++, done: n > 3 }; } };
  }
};
console.log(await Promise.all(input));

const abrupt = {
  [Symbol.iterator]() {
    return {
      i: 0,
      next() {
        if (this.i++ === 0) return { done: false, value: 1 };
        throw new Error('next');
      },
      return() { console.log('unexpected close'); return { done: true, value: undefined }; },
    };
  },
};
try {
  await Promise.all(abrupt);
} catch (e) {
  console.log(e.message);
}
const it = {
  [Symbol.iterator]() {
    let count = 0;
    return {
      get next() {
        console.log('lookup');
        return function () {
          count++;
          console.log('call',count);
          return {
            get done() { console.log('done'); return count > 1; },
            get value() { console.log('value'); return 9; }
          };
        };
      }
    };
  }
};
console.log(await Promise.all(it));

const pairs = { [Symbol.iterator]: function () { return [4,5].values(); } };
console.log(await Promise.all(pairs));

const throwing = {
  fail: true,
  get [Symbol.iterator]() {
    if (this.fail) throw new Error('lookup');
    return function () { return [9].values(); };
  },
};
const failure = Promise.all(throwing);
console.log('after lookup');
try {
  await failure;
} catch (e) {
  console.log(e.message);
}
throwing.fail = false;
console.log(await Promise.all(throwing));
const generator = { *[Symbol.iterator]() { yield 1; yield 2; } };
console.log(await Promise.all(generator));
