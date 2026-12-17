class AppError extends Error {
  constructor(message) {
    super(message);
  }
}
console.log(new AppError('boom').message);
console.log(new AppError('x') instanceof Error);
console.log(new AppError('x') instanceof AppError);