// A symbol key is an own property that no string-key walk lists; copies and the printer keep it.
const source = {
  [Symbol.iterator]() {
    return [4, 5].values();
  },
  a: 1,
};
console.log(Object.keys(source), Object.values(source), Object.entries(source).length);
console.log(Object.getOwnPropertyNames(source));
for (const key in source) console.log(key);
console.log(source);
console.log(JSON.stringify(source));
console.log(source[Symbol.iterator].name);

const copy = { b: 2, ...source };
console.log([...copy], Object.keys(copy));
