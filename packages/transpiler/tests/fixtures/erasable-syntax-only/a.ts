import other = require("./b");

enum Plain { A }
const enum Constant { A }
declare enum Ambient { A }

namespace Values { export const x = 1; }
namespace Types { export type T = 1; }
namespace Outer.Inner { export const y = 1; }
declare namespace Declared { const z: number; }
import alias = Values.x;

class C {
    constructor(public a: number, readonly b: number, c: number) {}
    method<T>(value: T): T { return value; }
}

const asserted = <number>(other as unknown);
const nested = <Array<number>>(<unknown>other);
const fine = other as unknown;

export { Plain, Constant, Ambient, Values, Types, Outer, Declared, alias, C, asserted, nested, fine };
