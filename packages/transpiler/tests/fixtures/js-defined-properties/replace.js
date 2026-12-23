const record = {};
Object.defineProperty(record, 'tag', {
  get() { return 'v'; },
});
const desc = Object.getOwnPropertyDescriptors(record);
desc.tag.get = () => 42;
if (desc.tag.get) {
  const answer = desc.tag.get();
  console.log(answer, typeof answer, answer.length, answer + 2);
}
