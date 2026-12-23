try { String.raw(); } catch (e) { console.log(e.name, e.message); }
function read(s) {
  console.log(Object.hasOwn(s, 'raw'), Object.hasOwn(s.raw, 'raw'));
}
read`x`;
function own(obj) {
  console.log(Object.hasOwn(obj, '0'), Object.hasOwn(obj, '01'), Object.hasOwn(obj, 'length'));
}
own([undefined]);
own(new Array(2));
own('abc');
own(42);
own(new Uint8Array(1));
function check(o) { return Object.hasOwn(o, 'x'); }
console.log(check({ x: undefined }), check({}), check({ get x() { throw new Error('getter'); } }));
class Base { get x() { throw new Error('inherited'); } }
console.log(check(new Base()));
for (const absent of [null, undefined]) {
  try { check(absent); } catch (e) { console.log(e.name, e.message); }
}
const raw = String.raw;
try { raw(); } catch (e) { console.log(e.name); }
function has(obj, key) { return Object.hasOwn(obj, key); }
console.log(has([1], 0), has({ x: 1 }, { toString() { console.log('key'); return 'x'; } }));
const bad = { toString() { throw new Error('bad key'); } };
try { has(null, bad); } catch (e) { console.log(e.name); }
try { has({}, bad); } catch (e) { console.log(e.message); }
class Parent { static x = 1; }
class Child extends Parent {}
console.log(has(Parent, 'x'), has(Child, 'x'), 'x' in Child);
console.log(has(String, 'raw'), has(raw, 'name'), has(raw, 'prototype'));
console.log(has(/a/, 'lastIndex'), has({}, 'constructor'));
const inherited = Object.create({ x: 1 });
console.log(check(inherited), 'x' in inherited);
