// A required parameter after an optional one is an error in every kind of signature, once per list.
function f(a?: number, b: number, c: number): void {}
const g = (a?: number, b: string) => a;
type H = (a?: number, b: string) => void;
interface I {
    m(a?: number, b: string): void;
    (a?: number, b: string): void;
}
class C {
    constructor(a?: number, { b }: { b: number }) {}
    set(a?: number, b: string) {}
}

// A parameter with a default may follow, and so may a rest parameter.
function ok(a?: number, b = 1, ...rest: number[]): void {}
function defaultFirst(a = 1, b: number): void {}
function both(a?: number = 1, b: number): void {}

// What follows a default is not checked against it, only against `?`.
function mixed(a = 1, b?: number, c: number): void {}

export { f, g, C, ok, defaultFirst, both, mixed };
export type { H, I };
