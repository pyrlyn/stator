const obj = Object.create(null);
Object.defineProperty(obj, 'a', { value: 1, enumerable: true });
console.log(obj.a);

const host = { _x: 9 };
Object.defineProperty(host, 'x', {
  enumerable: true,
  get: function () {
    return this._x;
  },
});
console.log(host.x);
