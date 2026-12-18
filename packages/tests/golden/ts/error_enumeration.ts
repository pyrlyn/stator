// A standard error's `message` and `cause` are non-enumerable own properties and `name` is
// inherited, so no own-key walk sees them; `cause` is a property only when the options bag had one.
const e: Error = new Error('plain');
console.log(`${Object.keys(e).length} ${JSON.stringify(e)}`);
console.log(`${'cause' in e} ${'message' in e}`);
const c: Error = new TypeError('caused', { cause: 'root' });
console.log(`${'cause' in c} ${Object.keys(c).length} ${JSON.stringify(c)}`);
