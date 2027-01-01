// A spread that always holds a property replaces what was written before it.
interface Point { x: number; y: number }
declare const point: Point;
declare const partial: Partial<Point>;
declare const maybe: Point | undefined;
declare const either: Point | { x: string };
declare const merged: Partial<Point> & { x: number };
declare const flag: boolean;

export const before = { x: 1, z: 2, ...point };
export const after = { ...point, x: 1 };
export const between = { x: 1, ...partial, ...point };
export const optional = { x: 1, ...partial };
export const nullable = { x: 1, ...maybe };
export const guarded = { x: 1, ...(flag && point) };
export const choice = { x: 1, ...(flag ? point : {}) };
export const union = { x: 1, y: 2, ...either };
export const intersection = { x: 1, y: 2, ...merged };
export const literal = { x: 1, ...{ x: 2 } };
export const method = { x() {}, get y() { return 1; }, ...point };
export const named = { ["x"]: 1, ...point };
export const list = { length: 1, toString: 2, ...[1, 2] };
declare const s: unique symbol;
declare namespace N { const s: unique symbol; }
declare const held: { [N.s]: number };
export const symbols = { [s]: 1, ...held };
export function generic<T extends Point, U extends Partial<Point>>(t: T, u: U) {
    return [{ x: 1, ...t }, { x: 1, ...u }];
}
export function untyped(any: any) {
    return { x: 1, ...any };
}
