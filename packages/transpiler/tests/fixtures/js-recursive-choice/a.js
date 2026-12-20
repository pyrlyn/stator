const pick = Math.random() > 0.5;
const even = pick
  ? (n) => (n === 0 ? true : !even(n - 1))
  : (n) => n % 2 === 0;
const odd = (pick && ((n) => (n === 0 ? false : !odd(n - 1)))) || ((n) => n % 2 === 1);
even(3).missing();
odd(2).missing();
