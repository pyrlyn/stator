// @mode: js
// @verdict: not-yet
// @code: STA1214
// SUBSET.md: Class inheritance -- a member function under a name every error carries as a slot

class AppError extends Error {
  get name() {
    return 'AppError';
  }
}
void AppError;
