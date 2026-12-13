// @mode: js
const id = Symbol("id");
console.log(typeof id);
console.log(typeof Symbol);
const unique = Symbol();
console.log(typeof unique);
console.log(id !== unique);
console.log(String(id));
