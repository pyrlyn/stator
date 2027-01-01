// A class extending a standard error carries that error's own state: the message and the cause the
// constructor was given, the inherited name until one is assigned, and nothing extra in its keys.
class AppError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = 'AppError';
    this.code = 1;
  }
}
class Quiet extends Error {
  constructor(message) {
    super(message);
    this.code = 7;
  }
}
class Bare extends Error {}
class Deeper extends Bare {}
class BadType extends TypeError {}

const show = (e) =>
  [e.name, e.message, String(e), `${e}`, e.cause, e.code, Object.keys(e).join()].join('|');

console.log(show(new AppError('a')));
console.log(show(new AppError('b', { cause: 'why' })));
console.log(show(new Quiet('c')));
console.log(show(new Quiet()));
console.log(show(new Quiet(5)));
console.log(show(new Bare('d', { cause: 1 })));
console.log(show(new Bare()));
console.log(show(new Deeper('e', { cause: 2 })));
console.log(show(new BadType('f')));

const e = new AppError('g', { cause: 3 });
console.log('cause' in e, 'cause' in new AppError('g'), 'name' in new Quiet('g'));
console.log(Object.hasOwn(e, 'message'), Object.hasOwn(e, 'name'), Object.hasOwn(new Quiet('g'), 'name'));
console.log(JSON.stringify(e), JSON.stringify(new Quiet('g')), JSON.stringify({ ...new Quiet('g') }));
console.log(e instanceof AppError, e instanceof Error, e instanceof TypeError);
console.log(new BadType('h') instanceof TypeError, new BadType('h') instanceof Error);

e.message = 'changed';
console.log(String(e));
e.stack = 'mine';
console.log(e.stack);

try {
  throw new Deeper('thrown', { cause: e });
} catch (error) {
  console.log(error.message, String(error.cause), error instanceof Bare, error instanceof AppError);
}
