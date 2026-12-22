// @mode: js
// @verdict: dynamic
// SUBSET.md: Promise.prototype.constructor (T87)

console.log(Promise.resolve(1).constructor === Promise);
