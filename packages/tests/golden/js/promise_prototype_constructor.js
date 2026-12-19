const c = Promise.prototype.constructor;
console.log(c === Promise);

function read(Promise) {
  return Promise.prototype.constructor;
}
console.log(read({ prototype: { constructor: 23 } }));
console.log((Promise.prototype.constructor) === c);
