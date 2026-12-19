// @mode: js
// @verdict: dynamic
// SUBSET.md: Promise.prototype.constructor (T87)

const ctor = (Promise.prototype.constructor);
console.log(ctor === Promise);
