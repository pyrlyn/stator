function inspect(s) {
  const d = Object.getOwnPropertyDescriptor(s, 'raw');
  console.log(d.value === s.raw, d.writable, d.enumerable, d.configurable);
  console.log(Object.getOwnPropertyDescriptor(s.raw, 'raw') === undefined);
  console.log(Object.prototype.hasOwnProperty.call(s, 'raw'));
  console.log(Object.keys(s), Object.getOwnPropertyNames(s));
  const all = Object.getOwnPropertyDescriptors(s);
  console.log(all.raw.value === s.raw, all.length.value, all.length.enumerable);
  console.log(all[0].writable, all[0].enumerable, all[0].configurable);
  console.log(Object.getOwnPropertyNames(s.raw));
  d.value = 1;
  console.log(Object.getOwnPropertyDescriptor(s, 'raw').value === s.raw);
}
inspect`a\n${0}b`;
