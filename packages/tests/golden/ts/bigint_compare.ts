interface Account {
  readonly id: string;
  readonly balance: bigint;
}
const accounts: Account[] = [
  { id: 'b', balance: 10n },
  { id: 'a', balance: 9n },
  { id: 'c', balance: 100n },
];
accounts.sort((x, y) => (x.balance < y.balance ? -1 : 1));
console.log(accounts.map((account) => account.id).join(' '));

const first: Account = { id: 'd', balance: 9n };
console.log(String(first.balance + 1n), first.balance < 10n, first.balance === 9n);

function largest(values: readonly bigint[]): bigint {
  let best = 0n;
  for (const value of values) {
    if (value > best) {
      best = value;
    }
  }
  return best;
}
console.log(largest([9n, 10n, 2n]).toString());
console.log(9n < 10.5, 10n > 9);
