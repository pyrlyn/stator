// @mode: js
// @verdict: dynamic
// SUBSET.md: Class inheritance -- there is no stack trace, so `stack` reads `undefined` in js mode

class AppError extends Error {}
console.log(new AppError('x').stack === undefined);
