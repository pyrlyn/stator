// @mode: ts
// @verdict: not-yet
// @code: STA1214
// SUBSET.md: tagged templates
function tag(strings: TemplateStringsArray, value: number): string {
  return strings[0] + String(value);
}
console.log(tag`n=${1}`);
