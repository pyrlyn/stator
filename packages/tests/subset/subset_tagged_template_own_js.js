// @mode: js
// @verdict: dynamic
// SUBSET.md: tagged templates (T88)
function read(s) { console.log(Object.hasOwn(s, 'raw'), Object.hasOwn(s.raw, 'raw')); }
read`x`;
