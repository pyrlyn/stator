// An object literal written straight into a call binds its methods' `this` to the literal's own
// layout while the checker types `this` from the parameter (`{}`, `any`); reads and writes of
// declared and undeclared members used to stop the build with STA4031/STA4060.
function call(x) {
  return x.hi();
}
console.log(call({ n: 2, hi() { return this.n; } }));
console.log(call({ hi() { return this.missing; } }));

const p = Object.create({ hi() { return "hi " + this.n; } });
p.n = 3;
console.log(p.hi());

function twice(o) {
  o.bump();
  o.bump();
  return o.count;
}
console.log(twice({ count: 0, bump() { this.count = this.count + 1; } }));
console.log(twice({ bump() { this.count = (this.count || 0) + 10; } }));

const holder = { list: [{ name: "a", who() { return this.name + "!"; } }] };
console.log(holder.list[0].who());
