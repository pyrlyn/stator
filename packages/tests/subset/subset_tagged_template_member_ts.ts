// @mode: ts
// @verdict: not-yet
// @code: STA1214
// SUBSET.md: tagged templates with method receivers
class Base {
  tag(parts: TemplateStringsArray) { return parts[0] ?? ''; }
}
class Child extends Base {
  run(key: 'tag') { return super.tag`x` + super[key]`y`; }
}
const c = new Child();
console.log(c['tag']`z`, c.run('tag'));
