// The descriptor table keeps every own key, symbol keys last, and outlives the names it was built from.
const source = {
  [Symbol.iterator]() {
    return [4, 5].values();
  },
  a: 1,
  bb: 'two',
};
console.log(Object.getOwnPropertyDescriptors(source));
const target = Object.defineProperties({}, { first: { value: 1, enumerable: true }, second: { value: 2, enumerable: true } });
console.log(target, Object.keys(target));
