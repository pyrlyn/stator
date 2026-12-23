const base = { n: 1 };
const child = Object.create(base);
child.m = 2;
console.log(Object.getPrototypeOf(child) === base);
console.log(Object.getOwnPropertyNames(child).join(','));
const desc = Object.getOwnPropertyDescriptor(child, 'm');
console.log(desc.value);
console.log(desc.enumerable);
Object.setPrototypeOf(child, null);
console.log(Object.getPrototypeOf(child) === null);

const tagged = {};
Object.defineProperty(tagged, 'tag', {
  enumerable: false,
  get() {
    return 'v';
  },
});
console.log(tagged.tag);
const roundtrip = Object.getOwnPropertyDescriptor(tagged, 'tag');
console.log(typeof roundtrip.get);
console.log(Object.getOwnPropertyDescriptors(tagged).tag.get());

const descriptors = Object.getOwnPropertyDescriptors(tagged);
descriptors.tag.get = () => 42;
const answer = descriptors.tag.get();
const alias = answer;
const sum = answer + 2;
console.log(answer, typeof answer, alias.length, sum, sum.length, (2 + answer).length);
