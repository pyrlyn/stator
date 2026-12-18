// Issue #385: destructuring in a for-of binding.
const pairs = [
  [1, 2],
  [3, 4],
];
let sum = 0;
for (const [a, b] of pairs) {
  sum += a + b;
}
console.log(sum);