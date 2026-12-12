// @mode: js
// @verdict: dynamic
// SUBSET.md: Object reflection (defineProperty, create, descriptors, prototypes)

const o = Object.create({ x: 1 });
Object.defineProperty(o, 'y', { value: 2, enumerable: true });
export const sum = o.x + o.y;
export const hasY = Object.getOwnPropertyDescriptor(o, 'y') !== undefined;
