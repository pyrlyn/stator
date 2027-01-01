// @mode: js
// @verdict: dynamic
// A name the checker recognizes as some library's (TS2584, TS2582) and a shorthand property of an
// undeclared name (TS18004) are the same run-time question as any other undeclared name.
// SUBSET.md: reference to an undeclared name
console.log(typeof document, typeof describe);
try {
  console.log({ missing });
} catch (e) {
  console.log('caught');
}
