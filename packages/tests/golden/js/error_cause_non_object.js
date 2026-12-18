// Error(message, options) ignores non-object options per ECMA-262 §20.5.8.1 InstallErrorCause.
function makeError(opts) {
  return new Error('boom', opts);
}

for (const opts of [null, undefined, 42, 'str', true]) {
  const err = makeError(opts);
  console.log(err.message, err.cause, 'cause' in err);
}
