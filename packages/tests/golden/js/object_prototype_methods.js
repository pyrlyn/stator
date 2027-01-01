// docs/VALUE.md §4.27: the methods every object inherits from Object.prototype, on untyped
// receivers, class instances and prototype chains.
const box = { n: 1 };
console.log(box.hasOwnProperty('n'), box.hasOwnProperty('m'), box.valueOf() === box);
console.log(box.toString(), box.toLocaleString(), box.propertyIsEnumerable('n'));

function derive(proto) {
  function F() {}
  F.prototype = proto;
  return new F();
}
const grown = {};
grown.a = 1;
console.log(grown.hasOwnProperty('a'), grown.hasOwnProperty.call(box, 'n'));
console.log(grown.hasOwnProperty === Object.prototype.hasOwnProperty, 'toString' in grown);

// An own property or one on the chain shadows the inherited method, `undefined` included.
grown.toString = function () { return 'own ' + this.a; };
console.log(grown.toString(), grown.toLocaleString(), `${grown}`);
grown.valueOf = undefined;
console.log(typeof grown.valueOf, 'valueOf' in grown);
const child = derive(grown);
console.log(child.toString(), child.hasOwnProperty('a'), grown.isPrototypeOf(child));

// A chain that ends in null inherits nothing.
const bare = Object.create(null);
bare.k = 1;
console.log(typeof bare.toString, 'toString' in bare, typeof derive(bare).hasOwnProperty);
console.log(Object.prototype.hasOwnProperty.call(bare, 'k'));
const cut = {};
Object.setPrototypeOf(cut, null);
console.log(Object.getPrototypeOf(cut), typeof cut.valueOf);
Object.setPrototypeOf(cut, box);
console.log(Object.getPrototypeOf(cut) === box, typeof cut.valueOf);

console.log(Object.getPrototypeOf({}) === Object.prototype);
console.log(Object.getPrototypeOf(Object.getPrototypeOf({})), box.isPrototypeOf(1));

function inspect(v) {
  return [v.hasOwnProperty('length'), v.propertyIsEnumerable('length'), v.valueOf() === v].join();
}
console.log(inspect([1]), inspect('s'), inspect(() => 1), inspect(new Map()), inspect(5));

class Point {
  constructor(x) { this.x = x; }
  read(key) { return this.hasOwnProperty(key) ? this[key] : 'none'; }
}
class Named extends Point {
  toString() { return 'named ' + this.x; }
}
const p = new Point(1);
const q = new Named(2);
console.log(p.read('x'), p.read('y'), p.toString(), p.valueOf() === p, p.propertyIsEnumerable('x'));
console.log(q.toString(), q.toLocaleString(), q.hasOwnProperty('toString'), q.hasOwnProperty('x'));
p.toString = () => 'grown';
console.log(p.toString(), String(p));

console.log(Object.prototype.toString.call(new TypeError('t')));
function text(v) { return v.toString(); }
console.log(text(new RangeError('t')), text(new Map()), text([1, 2]), text(7), text(true));
