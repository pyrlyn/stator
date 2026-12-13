// typeof and printing a string that holds U+0000 must not take the symbol-prefix check down:
// the check reads the code units, it does not build a C-string key.
const s = "a\u0000b";
console.log(typeof s, s.length, typeof "", typeof "__x");
console.log((s + "!").length, String(s).length, [s].length);
console.log(typeof String.fromCharCode(0));
