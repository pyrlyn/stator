// A class cannot be named as the global the output calls, at any depth.
export class Object { }
export function scope() { return class Object { }; }
export namespace Inner { export class Object { } }
declare class Outer { }
export interface Uses { outer: Outer }
// These clash in the output alone, and `noEmit` writes none.
export const require = 1, __esModule = 1;
export enum exports { A }
