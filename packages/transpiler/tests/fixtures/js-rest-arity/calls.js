export const require = (name, required, ...rest) => ({ name, required, rest });
require('path');
require();

function collect(a, b, ...rest) { return rest.length; }
collect(1);
collect();

/** @param {string} name */
function annotated(name, required, ...rest) {}
annotated('path');

/** @type {(name: string, required: string, ...rest: string[]) => void} */
const contextual = (name, required, ...rest) => {};
contextual('path');
