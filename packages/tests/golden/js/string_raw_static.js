// `raw` is a non-enumerable static of String: readable and present, never printed.
console.log(String);
const raw = String.raw;
console.log('raw' in String, raw === String.raw);
console.log(String.raw`a\n${1}`);
