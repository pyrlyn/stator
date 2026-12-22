function make(fail) {
  console.log('receiver', fail);
  if (fail) throw new Error('stop');
  return Promise.resolve(1);
}
const p = Promise.resolve(2);
console.log(p.constructor === Promise);
console.log(make(false).constructor === Promise.prototype.constructor);
try {
  console.log(make(true).constructor === Promise);
} catch (error) {
  console.log(error.message);
}
