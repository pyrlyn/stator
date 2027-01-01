function after<T>(turns: number, value: T): Promise<T> {
  return turns === 0 ? Promise.resolve(value) : Promise.resolve().then(() => after(turns - 1, value));
}

const quick: number = await Promise.race([after(6, 1), after(2, 2), after(4, 3)]);
console.log(quick + 1);

const mixed: string | number = await Promise.race([after(1, 'text'), 5]);
console.log(typeof mixed === 'number' ? mixed * 2 : mixed.length);

interface Point {
  readonly x: number;
  readonly y: number;
}
const point: Point = await Promise.race(new Set([after(3, { x: 1, y: 2 }), after(1, { x: 3, y: 4 })]));
console.log(point.x + point.y, point);

function* failing(): Generator<Promise<number>, void, undefined> {
  yield after(1, 1);
  throw new Error('walk');
}
try {
  await Promise.race(failing());
} catch (error) {
  console.log((error as Error).message);
}

async function withTimeout(work: Promise<string>, turns: number): Promise<string> {
  const timeout = after(turns, 0).then((): string => {
    throw new Error('timeout');
  });
  return Promise.race([work, timeout]);
}
console.log(await withTimeout(after(1, 'done'), 5));
try {
  await withTimeout(after(9, 'done'), 2);
} catch (error) {
  console.log((error as Error).message);
}
