const proto = { kind: 'base' };
const obj = Object.create(proto);
console.log(obj.kind);

const map = Object.create(null);
Object.defineProperty(map, 'a', { value: 1, enumerable: true });
console.log(map.a);
console.log(Object.getPrototypeOf(map) === null);
