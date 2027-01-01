// A class whose evaluation can repeat is a closure: its methods, accessors, statics and field
// initializers read the variables of the evaluation that made it, and so do its instances.
const makeBox = (value) =>
  class Box {
    static made = 0;
    static origin = value;
    own = value;
    lazy = () => this.own + value;
    constructor(extra = value) {
      this.extra = extra;
      Box.made += 1;
    }
    get() {
      return value;
    }
    get held() {
      return value;
    }
    set held(next) {
      value = next;
    }
    self() {
      return Box;
    }
    peeked() {
      return Box.peek();
    }
    static peek() {
      return value;
    }
  };
const One = makeBox('one');
const Two = makeBox('two');
const one = new One();
const two = new Two('given');
console.log(one.get(), two.get(), one.own, two.lazy(), one.extra, two.extra);
console.log(One === Two, one.self() === One, one instanceof One, one instanceof Two);
one.held += '!';
console.log(one.held, one.peeked(), two.peeked(), One.origin, One.made, Two.made, One.name);
const again = new One();
console.log(again.get(), One.made, Two.made);

// Overriding, `super`, and an inherited member, each over the same evaluation.
function family(tag) {
  class Base {
    name() {
      return 'base ' + tag;
    }
    hello() {
      return 'hi ' + this.name();
    }
  }
  class Leaf extends Base {
    label = tag;
    name() {
      return 'leaf of ' + super.name();
    }
    get label2() {
      return this.label + tag;
    }
  }
  return [new Base(), new Leaf()];
}
const families = [family('a'), family('b')];
for (const [base, leaf] of families) {
  console.log(base.hello(), leaf.hello(), leaf.label2);
}

// One class per iteration, at module level and in a function.
const classes = [];
for (let i = 0; i < 3; i++) {
  class Turn {
    static id = i;
    at() {
      return i * 10 + Turn.id;
    }
  }
  classes.push(Turn);
}
console.log(classes.map((Turn) => Turn.id + new Turn().at()).join(' '));

// A hoisted function, a default parameter and a nested closure construct the class.
function counter(start, Step = class Unit { by() { return start; } }) {
  const made = create();
  function create() {
    return () => new Counter();
  }
  class Counter {
    next() {
      start += new Step().by();
      return start;
    }
  }
  return made();
}
const five = counter(5);
const seven = counter(7);
console.log(five.next(), five.next(), seven.next());

// The classes outlive the calls that made them.
const kept = [];
for (let i = 0; i < 200; i++) {
  const Kept = makeBox('k' + i);
  if (i % 50 === 0) {
    kept.push(new Kept());
  }
}
console.log(kept.map((k) => k.get() + k.lazy()).join(' '));
