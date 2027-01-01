// @mode: ts
// @verdict: not-yet
// @code: STA1214
// SUBSET.md: Class inheritance -- there is no stack trace, so ts mode has no `stack` to read

class AppError extends Error {}
console.log(new AppError('x').stack === undefined);
