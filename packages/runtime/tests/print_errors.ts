// print_errors.ts — the ground truth for print_errors.c. Same errors, same order, console.log.
// If these two files drift apart the diff is meaningless, so edit them together.
// Node prints an error's stack, which this runtime does not have; deleting it gives the
// stackless inspect form both sides can agree on.

const make = (ctor: ErrorConstructor, message: string, options?: { cause: unknown }) => {
  const e = options === undefined ? new ctor(message) : new ctor(message, options);
  delete e.stack;
  return e;
};
const show = (e: Error) => {
  console.log(e);
  console.log([e]);
  console.log(Object.keys(e));
  console.log(Object.getOwnPropertyNames(e));
  console.log(JSON.stringify(e));
  console.log('cause' in e, 'message' in e);
  console.log({ ...e });
};

show(make(Error, 'plain'));
show(make(TypeError, ''));
show(make(RangeError, 'with cause', { cause: 42 }));
show(make(Error, 'nested', { cause: make(SyntaxError, 'inner') }));

// Classes extending one: the class name leads a name that ends in `Error`, and an own `name` shows
// in the label only.
class AppError extends Error {
  code = 1;
}
class Problem extends TypeError {
  code = 2;
}
const fresh = <E extends Error>(e: E): E => {
  delete e.stack;
  return e;
};
const named = (e: Error, name: string): Error => {
  e.name = name;
  return e;
};
show(fresh(new AppError('sub')));
show(fresh(new AppError('sub', { cause: 42 })));
show(fresh(new Problem('odd')));
console.log(named(fresh(new AppError('own')), 'Custom'));
