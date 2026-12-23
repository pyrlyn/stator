// What compiled code appends without a call -- `push` in a loop whose numbers stay in
// registers -- and what such a loop asks once, where it is entered, rather than on every
// turn: each receiver, value and change that makes either ask the generic code instead.
interface Item {
  x: number;
  y: number;
}
function fill(n: number, seed: number): Item[] {
  const out: Item[] = [];
  for (let i = 0; i < n; i += 1) out.push({ x: i, y: seed });
  return out;
}
function sum(items: Item[]): number {
  let total = 0;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    total += item.x + item.y;
  }
  return total;
}
console.log(sum(fill(1000, 0.5)), fill(0, 1).length, sum(fill(1, -0)), fill(3, NaN).length);
console.log(sum(fill(4, 'seed' as unknown as number)), String(fill(2, 1)[1].y));

// The run the literals are taken from ends in the middle of the loop, and the collection
// that follows takes the array's dirty bit: most of what is allocated before it is padding.
const padding: number[][] = [];
for (let i = 0; i < 7; i += 1) padding.push(new Array<number>(120000).fill(i));
const many = fill(30000, 2);
console.log(many.length, sum(many), many[29999].x, many[0].y, padding.length);

// Other receivers at one site, and the length `push` answers.
interface Sink {
  push(v: Item): number;
}
let taken = 0;
const counter: Sink = {
  push(v: Item): number {
    taken += v.x;
    return 7;
  },
};
function into(target: Sink, n: number): number {
  let got = 0;
  for (let i = 0; i < n; i += 1) got += target.push({ x: i, y: 1 });
  return got;
}
const real: Item[] = [];
console.log(into(real, 20), real.length, into(counter, 20), taken, into(real, 5), real.length);
const tagged: Item[] & { note?: string } = [];
tagged.note = 'own';
console.log(into(tagged, 10), tagged.length, tagged.note, sum(tagged));
const own: Item[] = [];
(own as unknown as Sink).push = (v: Item): number => -v.x;
console.log(into(own, 4), own.length);
const holes = new Array<Item>(5);
console.log(into(holes, 3), holes.length, holes[5].x, String(holes[4]));
function guarded(target: unknown, n: number): string {
  try {
    return String(into(target as Sink, n));
  } catch (e) {
    return e instanceof TypeError ? 'TypeError' : 'other';
  }
}
console.log(guarded(null, 0), guarded(null, 2), guarded(3, 2), guarded({}, 1), guarded('s', 1));

// What is appended: a number from a register, an object made elsewhere, and a literal that
// is written and read again after the array has it.
function halves(n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i += 1) out.push(i * 0.5);
  return out;
}
function repeated(n: number, item: Item): Item[] {
  const out: Item[] = [];
  for (let i = 0; i < n; i += 1) out.push(item);
  return out;
}
function later(n: number): number {
  const out: Item[] = [];
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    const item = { x: i, y: 0 };
    out.push(item);
    item.y = i * 2;
    total += out[i].y + item.x;
  }
  return total + out.length;
}
const shared = { x: 3, y: 4 };
console.log(halves(9).join(), sum(repeated(6, shared)), repeated(2, shared)[1] === shared, later(50));

// Two places that append in one loop, to two arrays and to one, and a length read between.
function twin(a: Item[], b: Item[], n: number): number {
  for (let i = 0; i < n; i += 1) {
    a.push({ x: i, y: 1 });
    b.push({ x: -i, y: 2 });
  }
  return a.length * 1000 + b.length;
}
const left: Item[] = [];
const right: Item[] = [];
console.log(twin(left, right, 30), twin(left, left, 30), sum(left), sum(right));
function counted(n: number): number {
  const out: Item[] = [];
  let seen = 0;
  for (let i = 0; i < n; i += 1) {
    out.push({ x: i, y: i });
    seen += out.length;
  }
  return seen;
}
function trimmed(n: number): number {
  const out: Item[] = [];
  for (let i = 0; i < n; i += 1) {
    out.push({ x: i, y: 0 });
    if (i % 7 === 6) out.length = 2;
  }
  return out.length * 100 + out[out.length - 1].x;
}
console.log(counted(40), counted(0), trimmed(40), trimmed(7));

// An append that no turn reaches, to what is no array.
function sometimes(target: unknown, n: number, on: boolean): number {
  let count = 0;
  for (let i = 0; i < n; i += 1) {
    if (on) count += (target as Item[]).push({ x: i, y: 0 });
    count += 1;
  }
  return count;
}
console.log(sometimes(3, 50, false), sometimes(null, 50, false), sometimes([], 50, true));
console.log(sometimes('text', 2, false), sometimes(undefined, 9, false), sometimes(counter, 3, true));

// A member of an object the loop does not change is read where the loop is entered.
interface Scale {
  k: number;
  bias: number;
}
function scaled(cfg: Scale, n: number): number {
  let total = 0;
  for (let i = 0; i < n; i += 1) total += cfg.k * i + cfg.bias;
  return total;
}
let reads = 0;
const metered = {
  get k(): number {
    reads += 1;
    return reads;
  },
  bias: 0,
};
console.log(scaled({ k: 2, bias: 0.5 }, 100), scaled({ bias: 1, k: 3 }, 10), scaled(metered, 10), reads);
console.log(
  scaled({ k: '2', bias: 1 } as unknown as Scale, 5),
  scaled({ k: true, bias: null } as unknown as Scale, 4),
  scaled({ k: { valueOf: (): number => 4 }, bias: undefined } as unknown as Scale, 3),
  scaled({ k: 1 } as Scale, 2),
  scaled([5] as unknown as Scale, 2),
);
function entered(cfg: unknown, n: number): string {
  try {
    return String(scaled(cfg as Scale, n));
  } catch (e) {
    return e instanceof TypeError ? 'TypeError' : 'other';
  }
}
console.log(entered(null, 0), entered(null, 1), entered(undefined, 3), entered(8, 2), entered('k', 2));

// The member changes while the loop runs: through a call, through another name for the
// object, and with the object's shape.
function raise(cfg: Scale): void {
  cfg.k += 1;
}
function drifting(cfg: Scale, n: number): number {
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    total += cfg.k;
    if (i % 4 === 3) raise(cfg);
  }
  return total;
}
function aliased(cfg: Scale, alias: Scale, n: number): number {
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    total += cfg.k + cfg.bias;
    alias.k = i;
  }
  return total;
}
function reshaped(cfg: Scale & { extra?: number }, n: number): number {
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    total += cfg.k;
    if (i === 5) cfg.extra = 9;
    if (i > 5) total += cfg.extra === undefined ? 0 : cfg.extra;
  }
  return total;
}
const one = { k: 1, bias: 10 };
const two = { k: 1, bias: 10 };
console.log(drifting({ k: 1, bias: 0 }, 20), aliased(one, one, 10), aliased(one, two, 10), two.k);
console.log(reshaped({ k: 2, bias: 0 }, 12), reshaped({ k: 2, bias: 0, extra: 1 }, 12));

// A read on a path that some turns skip, or that every turn skips, of what cannot be read.
function either(a: Item, b: unknown, n: number): number {
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    if (i % 3 === 0) total += a.x;
    else total += (b as number[]).length;
  }
  return total;
}
function never(b: unknown, n: number): number {
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    if (i < 0) total += (b as number[]).length + (b as Item).x;
    total += i;
  }
  return total;
}
console.log(either(shared, [1, 2, 3], 30), either(shared, 'four', 30), either(shared, { length: 0.5 }, 9));
console.log(never(null, 20), never(undefined, 20), never(7, 20), never(shared, 20));

// A loop inside a loop, and an array that a call makes longer while the loop reads it.
function grid(rows: Item[], n: number): number {
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < rows.length; j += 1) total += rows[j].x * i;
  }
  return total;
}
function extend(xs: number[]): void {
  xs.push(xs.length, xs.length + 1);
}
function chased(xs: number[], n: number): number {
  let total = 0;
  for (let i = 0; i < xs.length && i < n; i += 1) {
    total += xs[i];
    if (i % 5 === 0) extend(xs);
  }
  return total;
}
console.log(grid(fill(12, 1), 9), grid([], 5), chased([1, 2], 40), chased([], 3));

// A member that is no number where arithmetic follows the read, and where none does.
function lastOf(items: Item[]): unknown {
  let last: unknown = null;
  for (let i = 0; i < items.length; i += 1) last = items[i].x;
  return last;
}
const probe = {
  get x(): number {
    reads += 1;
    return 100;
  },
  y: 0,
};
const odd = [
  { x: 'a', y: 1 },
  { x: true, y: null },
  { x: undefined, y: 2 },
  { x: 1, y: { valueOf: (): number => 5 } },
  probe,
] as unknown as Item[];
console.log(String(sum(odd)), reads, String(lastOf(odd)), String(lastOf(odd.slice(0, 2))), reads);
