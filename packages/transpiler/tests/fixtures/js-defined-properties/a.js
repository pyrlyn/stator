const tagged = {};
Object.defineProperty(tagged, 'tag', {
  get() { return 'v'; }
});
tagged.tag.toUpperCase();
tagged.tag.toFixed();
const descriptors = Object.getOwnPropertyDescriptors(tagged);
descriptors.tag.get?.().toFixed();
tagged.tag = 'changed';
Object.defineProperty(tagged, 'count', { value: 1, writable: true });
tagged.count = 2;
tagged.count.toFixed();
