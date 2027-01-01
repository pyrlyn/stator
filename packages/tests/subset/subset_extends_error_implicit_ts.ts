// @mode: ts
// @verdict: static
// SUBSET.md: Class inheritance -- no constructor: the error's own `(message, options)` is forwarded

class AppError extends Error {}
class Deeper extends AppError {}
void AppError;
void Deeper;
