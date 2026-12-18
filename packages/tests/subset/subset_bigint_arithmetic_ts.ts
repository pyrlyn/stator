// @mode: ts
// @verdict: static
// SUBSET.md: BigInt primitive

const p: bigint = 6n * 7n / 4n % 5n;
const q: bigint = 2n ** 10n;
console.log(`${p} ${q}`);
