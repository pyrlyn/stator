class Base {
  static label = 'base';
  static tag(s, n) { return this.label + s[0] + n; }
}
class Child extends Base {
  static label = 'child';
  static tag() { return 'override'; }
  static direct(n) { return super.tag`:${n}`; }
  static computed(k, n) { return super[k]`#${n}`; }
}
class Leaf extends Child { static label = 'leaf'; }
console.log(Child.tag(), Child.direct(1), Leaf.direct(2), Leaf.computed('tag', 3));
