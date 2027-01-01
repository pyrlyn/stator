// Indirect eval and `new Function` in a loop: scripts whose code is released when they end, next
// to ones whose functions keep theirs (docs/ENGINE.md §3.1).
const evalScript = eval;
const parts: string[] = [];
let sum = 0;
for (let i = 0; i < 40; i += 1) {
  sum += evalScript(`let q = 0; for (let j = 0; j < 4; j += 1) q += j * ${i}; q`);
  const made = evalScript(`({ name: 'n' + ${i}, list: [${i}, 'two', /x${i}/g] })`);
  if (i % 13 === 0) parts.push(made.name, String(made.list));
}
parts.push(String(sum));

const kept: (() => string)[] = [];
for (let i = 0; i < 4; i += 1) {
  kept.push(evalScript(`{ const tag = 'k' + ${i}; () => tag + ':' + evalCount; }`));
  evalScript(`var evalCount = ${i}`);
}
parts.push(kept.map((f) => f()).join());

const add = new Function('a', 'b', 'return a + b');
for (let i = 0; i < 20; i += 1) sum = add(sum, evalScript(`(0, eval)('${i} * 2')`));
parts.push(String(sum));

for (const source of ['null.x', 'throw new RangeError("out")', 'let x = ;', 'missing365']) {
  try {
    evalScript(source);
  } catch (e) {
    parts.push((e as Error).name);
  }
}
parts.push(kept[1]!(), evalScript('evalCount + 1'));
console.log(parts.join('\n'));
