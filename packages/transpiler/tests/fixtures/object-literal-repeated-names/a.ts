// Two values, two methods, two getters, or a mix of them under one name.
const values = { x: 1, x: 2 };
const quoted = { a: 1, "a": 2, 1: 0, "1": 1 };
const methods = { m() {}, m() {} };
const pair = { get p() { return 1; }, set p(v) {} };
const getters = { get p() { return 1; }, get p() { return 2; } };
const third = { get p() { return 1; }, set p(v) {}, get p() { return 2; } };
const mixed = { p: 1, get p() { return 2; } };
const callable = { m() {}, m: 1 };
const x = 1;
const shorthand = { x, x: 2 };
const proto = { __proto__: null, other: 1, "__proto__": null };

// A computed name counts when its type is one literal.
const key = "k";
const computed = { [key]: 1, k: 2 };
const symbol = { [Symbol.iterator]: 1, [Symbol.iterator]: 2 };
declare namespace N { const s: unique symbol; }
declare const s: unique symbol;
const symbols = { [s]: 1, [N.s]: 2 };
const repeated = { [s]: 1, [N.s]: 2, [s]: 3 };
declare const open: string;
const unknown = { [open]: 1, [open]: 2 };

// A target that is assigned from may name a property twice.
let a: number, b: number;
({ x: a, x: b } = values);

export { quoted, methods, pair, getters, third, mixed, callable, shorthand, proto, computed, symbol, symbols, repeated, unknown, a, b };
