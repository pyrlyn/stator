// A class declared inside a function reads the variables of the evaluation that made it.
abstract class Shape {
  abstract area(): number;
  describe(): string {
    return `area ${this.area()}`;
  }
}

function scaled(factor: number, label: string): Shape[] {
  class Square extends Shape {
    static made = 0;
    readonly unit = label;
    private readonly side: number;
    constructor(side: number) {
      super();
      this.side = side;
      Square.made += 1;
    }
    area(): number {
      return this.side * this.side * factor;
    }
    override describe(): string {
      return `${this.unit} ${super.describe()} of ${Square.made}`;
    }
  }
  class Half extends Square {
    override area(): number {
      return super.area() / 2;
    }
  }
  return [new Square(2), new Half(3)];
}

const plain = scaled(1, 'plain');
const triple = scaled(3, 'triple');
for (const shape of [...plain, ...triple]) {
  console.log(shape.describe());
}

// The class is named from a loop body, a nested closure and a `for-of` over its instances.
function readers(names: string[]): (() => string)[] {
  const out: (() => string)[] = [];
  for (const name of names) {
    class Reader {
      readonly index: number;
      constructor(index: number) {
        this.index = index;
      }
      get text(): string {
        return name + String(this.index);
      }
    }
    for (const reader of [new Reader(0), new Reader(1)]) {
      out.push(() => `${reader.text} ${String(new Reader(9) instanceof Reader)}`);
    }
  }
  return out;
}
console.log(readers(['x', 'y']).map((read) => read()).join(', '));

// A generic class has one descriptor per tuple, each bound to the evaluation too.
function boxed(suffix: string): string {
  class Box<T> {
    private readonly value: T;
    constructor(value: T) {
      this.value = value;
    }
    show(): string {
      return String(this.value) + suffix;
    }
  }
  return new Box<number>(1).show() + new Box<string>('s').show();
}
console.log(boxed('!'), boxed('?'));
