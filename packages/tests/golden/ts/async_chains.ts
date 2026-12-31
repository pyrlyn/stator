// Two async chains joined by Promise.all, each awaiting another async function in a loop
// (plan/T76). The collector released the references of a finished frame twice when the sweep
// that freed the frame found it a cycle candidate, and the count check stopped the program.
async function step(value: number): Promise<number> {
  await null;
  return value + 1;
}
async function chain(start: number, length: number): Promise<number> {
  let value = start;
  for (let i = 0; i < length; i += 1) value = await step(value);
  return value;
}
async function main(): Promise<void> {
  let total = 0;
  for (let round = 0; round < 1000; round += 1) {
    const r = await Promise.all([chain(round, 100), chain(1, 100)]);
    total += (r[0] ?? 0) + (r[1] ?? 0);
  }
  console.log(total);
}
void main();
