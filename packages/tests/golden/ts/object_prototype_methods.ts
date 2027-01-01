// docs/VALUE.md §4.27: a class instance inherits Object.prototype's methods in ts mode too.
class Point {
  x = 1;
}
const p = new Point();
const text: string = p.toString();
console.log(text, text.length, p.hasOwnProperty('x'), p.hasOwnProperty('y'));
console.log(p.valueOf() === p, p.propertyIsEnumerable('x'));
function size(value: string): number {
  return value.length;
}
console.log(size(p.toString()), size(p.toLocaleString()));
