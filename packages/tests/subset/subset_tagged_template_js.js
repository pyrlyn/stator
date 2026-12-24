// @mode: js
// @verdict: dynamic
// SUBSET.md: tagged templates
function tag(strings, value) { return strings[0] + String(value); }
console.log(tag`n=${1}`);
