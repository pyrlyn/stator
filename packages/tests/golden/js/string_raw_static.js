// `raw` is a non-enumerable static of String: readable and present, never printed.
console.log(String);
console.log('raw' in String, String.raw === String.raw);
console.log(String.raw`a\n${1}`);
