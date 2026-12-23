// @mode: js
// @verdict: dynamic
// SUBSET.md: tagged templates with method receivers
class Base {
  tag(parts) { return parts[0]; }
}
class Child extends Base {
  run(key) { return super.tag`x` + super[key]`y`; }
}
const c = new Child();
console.log(c['tag']`z`, c.run('tag'));
