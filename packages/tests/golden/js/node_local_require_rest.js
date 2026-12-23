const require = (name, required, ...rest) => ({ name, required, rest });
console.log(require('path'));
console.log(require());
console.log(require('node:path', 'second', 1, 2));
console.log(require.length);
