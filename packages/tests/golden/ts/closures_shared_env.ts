// Pairs of closures over one environment that outlive a collection and then die together
// (plan/T76). The sweep that frees such a pair releases the environment's references; they must
// not be released again at the next collection.
class Box {
  readonly items: number[];
  constructor(n: number) {
    this.items = [n, n + 1];
  }
}

function pair(n: number): (() => number)[] {
  let box = new Box(n);
  return [
    () => box.items[0] ?? 0,
    () => {
      box = new Box(n + 1);
      return box.items[1] ?? 0;
    },
  ];
}

let total = 0;
let kept: (() => number)[][] = [];
for (let round = 0; round < 10; round += 1) {
  const next: (() => number)[][] = [];
  for (let i = 0; i < 20000; i += 1) next.push(pair(i));
  for (const closures of next) for (const read of closures) total += read();
  kept = next;
}
console.log(total, kept.length);
