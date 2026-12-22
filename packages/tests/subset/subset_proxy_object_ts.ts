// @mode: ts
// @verdict: error
// @code: STA1106
// SUBSET.md: Proxy object

const p = new Proxy({}, {});
export { p };
