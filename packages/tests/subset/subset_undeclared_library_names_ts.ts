// @mode: ts
// @verdict: error
// @code: STA0012
// The same source in ts mode: the checker's refusal stands whatever library it suggests.
// SUBSET.md: reference to an undeclared name
console.log(typeof document, typeof describe);
try {
  console.log({ missing });
} catch (e) {
  console.log('caught');
}
