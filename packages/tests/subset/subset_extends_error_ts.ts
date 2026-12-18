// @mode: ts
// @verdict: static

class AppError extends Error {
  constructor(m: string) {
    super(m);
  }
}
void AppError;