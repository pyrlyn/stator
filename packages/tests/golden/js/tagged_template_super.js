class Base {
  tag(s, n) { return this.label + s[0] + n + s.raw[1]; }
  second(s, n) { return this.label + n; }
}
class Child extends Base {
  label = 'child';
  tag() { return 'override'; }
  direct(n) { return super.tag`:${n}!`; }
  computed(k, n) { return super[k]`#${n}.`; }
}
class Leaf extends Child {}
const x = new Leaf();
console.log(x.tag(), x.direct(2), x.computed('tag', 3), x.computed('second', 4));
try { x.computed('missing', 5); } catch (e) { console.log(e.name); }
