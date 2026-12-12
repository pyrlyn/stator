async function* ticks() { yield 1; }
console.log(typeof ticks().next);
async function* two() { yield 10; }
two().next().then((r) => console.log(r.value, r.done));
