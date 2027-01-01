function message(run: () => bigint | string): string {
  try {
    return String(run());
  } catch (error) {
    return error instanceof Error ? `${error.name}: ${error.message}` : 'not an error';
  }
}

const half: number = 0.5;
const word: string = 'twelve';
console.log(message(() => BigInt(half)));
console.log(message(() => BigInt(word)));
console.log(message(() => BigInt('12')));

interface Account {
  readonly id: string;
  readonly balance: bigint;
}
const account: Account = { id: 'a1', balance: 10n };
console.log(message(() => JSON.stringify(account)));
const balance = 10n;
console.log(JSON.stringify({ id: account.id, balance: balance.toString() }));
