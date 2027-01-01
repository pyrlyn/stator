// A parameter cannot read itself or what comes after it while its initializer runs.
function own(a: number = a) { return a; }
function later(a: number = b, b: number = 1) { return a + b; }
function earlier(a = 1, b = a) { return a + b; }
const arrow = (a: number = b, b = 1) => a + b;
class Members {
    constructor(a: number = b, public b: number = 1, public c: number = c) { }
    method(a: number = b, b = 1) { return a + b; }
    static create(a: Members = new Members(a.b)) { return a; }
}

// Nested expressions, member access, shorthand properties and templates read it as well.
function nested(a: unknown = { b, c: [c.length], d: `${d}` }, b = 1, c = '', d = 2) { return [a, b, c, d]; }

// Code that runs later may read anything.
function deferred(
    a = () => b,
    c = function () { return b + e; },
    d = { m() { return b; }, get g() { return b; } },
    f = class { x = b; m() { return b; } },
    b = 1,
    e = 2,
) { return [a, c, d, f, b, e]; }

// A class evaluates its static members and its computed names at once.
function statics(a = class { static x = b; }, b = 1) { return [a, b]; }
function staticBlock(a = class { static { b.toFixed(); } }, b = 1) { return [a, b]; }
function computed(a = class { [b] = 1; }, b: string = '') { return [a, b]; }
function methodName(a: object = { [b]() { return b; } }, b: string = '') { return [a, b]; }
function heritage(a = class extends b { }, b = class { }) { return [a, b]; }

// So does a function called where it is written, unless it is async or a generator.
function called(a = (() => b)(), b: number = 1) { return [a, b]; }
function calledExpr(a = (function () { return b; })(), b: number = 1) { return [a, b]; }
function calledAsync(a = (async () => b)(), b: number = 1) { return [a, b]; }
function calledGenerator(a = (function* () { yield b; })(), b: number = 1) { return [a, b]; }
function calledWithParam(a = ((p: number) => p + b)(1), b: number = 1) { return [a, b]; }
function calledWithInitializer(a = ((p: number = b) => p)(), b: number = 1) { return [a, b]; }
function calledWithPattern(a = (() => { const { x = b } = { x: 1 }; return x; })(), b: number = 1) { return [a, b]; }

// An element of a pattern is checked against its neighbours.
function elements({ a = b, b = 1, c = a, d = d }: { a?: number; b?: number; c?: number; d?: number }) { return [a, b, c, d]; }
function tuple([a = b, b = 1]: number[], c: number = d, d = a) { return [a, b, c, d]; }
function inner({ a: { b = c } }: { a: { b?: number } }, c = 1) { return [b, c]; }
function key({ [k]: a }: Record<string, number>, k: string = '') { return [a, k]; }
function ownKey({ k, [k]: a }: Record<string, string>) { return [a, k]; }
function keyBefore(k: string, { [k]: a }: Record<string, number>) { return [a, k]; }
function pattern({ a }: { a: number } = { a: b }, b = 1) { return [a, b]; }
function patternSelf({ a }: { a: number } = { a }) { return a; }

// Types are not values, and the block declares functions and classes that an initializer can name.
function types(a: typeof b = 1, b = 2) { return [a, b]; }
function query(a = null as unknown as typeof b, b = 2) { return [a, b]; }
function hoisted(a = g()) { function g() { return 1; } return a + g(); }
function classInBody(a: unknown = C) { class C { } return [a, C]; }

// An outer name of the same spelling is not reached past the parameter, a variable of the block is.
declare const x: number;
function shadowed(a = x, x: number = 1) { return [a, x]; }
function blockVariable(a = x) { var x = 'block'; return [a, x]; }
function nestedFunction(a: () => unknown = (b = a) => b) { return a(); }
