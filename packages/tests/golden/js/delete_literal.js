// `delete` of a member an object literal declares. A literal is a fixed layout only while nothing
// in the program removes one of its members, so every read, walk and print below goes through the
// shape table.
const obj = { a: 1, b: 2 };
console.log(delete obj.a, obj.b, obj.a, 'a' in obj, obj);

const nested = {
  a: 1,
  b: { c: 1, d: 2 },
  show() {
    return this.b;
  },
};
delete nested.b.c;
console.log(nested.b, nested.show());
delete nested['a'];
console.log(Object.keys(nested));

// The receiver is an untyped parameter: the name alone says which literals may lose it.
function strip(value) {
  delete value.secret;
  return value;
}
console.log(strip({ id: 1, secret: 's' }), strip({ secret: 1 }));

// Two literals of one shape meet in the array.
const list = [
  { k: 1, v: 'x' },
  { k: 2, v: 'y' },
];
for (const entry of list) {
  delete entry.v;
}
console.log(
  list,
  list.map((entry) => entry.k + 1),
);

const copy = { ...obj, z: 3 };
delete copy.z;
console.log(copy, JSON.stringify(copy));

// The key is a value, so any declared member may go.
function removeOne(key) {
  const counts = { one: 1, two: 2, three: 3 };
  delete counts[key];
  return counts;
}
console.log(removeOne('two'), removeOne('four'));

// A returned literal still takes writes, and a re-added key goes to the end.
function pair(n) {
  return { n, twice: n * 2 };
}
const made = pair(4);
made.n += 1;
delete made.twice;
made.extra = true;
made.twice = 0;
console.log(made, made.n);

const frozen = Object.freeze({ x: 1 });
try {
  delete frozen.x;
} catch (error) {
  console.log(error.name + ': ' + error.message);
}

// A class that declares one of the names keeps its layout.
class Secret {
  secret = 'kept';
}
console.log(new Secret().secret);
