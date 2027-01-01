// A symbol as a property key: it is its own key, not the text `Symbol(k)`, so two symbols of one
// description are two properties and the walks over string keys do not see either.
const first = Symbol('k');
const second = Symbol('k');
const o = { a: 1 };
o[first] = 2;
o[second] = 3;
console.log(o[first], o[second], o['Symbol(k)']);
console.log(Object.keys(o), JSON.stringify(o), Object.entries(o).length, Object.values(o).length);
console.log(Object.getOwnPropertyNames(o));
for (const name in o) console.log('for-in', name);
console.log(first in o, Symbol('k') in o, 'Symbol(k)' in o);
console.log(o);

o['Symbol(k)'] = 'text';
console.log(o[first], o['Symbol(k)'], Object.keys(o));

// Copies carry it; a removal takes the one it names.
const spread = { ...o };
const assigned = Object.assign({}, o);
console.log(spread[first], assigned[second]);
const bag = JSON.parse('{"x":1}');
bag[first] = 1;
bag[second] = 2;
console.log(delete bag[first], bag[first], bag[second], Object.keys(bag));

// A literal with a computed key, a class instance, and a function's own property.
const tag = Symbol('tag');
const literal = { [tag]: 'literal', b: 1 };
console.log(literal[tag], Object.keys(literal));
class Box {
  constructor() {
    this[tag] = 'boxed';
    this.size = 1;
  }
}
const box = new Box();
console.log(box[tag], Object.keys(box), tag in box);
console.log(first.description, Symbol('').description === '', Symbol().description);
console.log(String(Symbol()), String(Symbol('')), String(first));
console.log(first.length, first.size);

// The messages name the symbol as Node does.
const frozen = Object.freeze({ [first]: 0 });
const remove = (from) => delete from[first];
const nothing = JSON.parse('null');
for (const act of [
  () => nothing[first],
  () => {
    nothing[first] = 1;
  },
  () => {
    frozen[first] = 1;
  },
  () => remove(frozen),
  () => first in JSON.parse('"text"'),
]) {
  try {
    act();
  } catch (e) {
    console.log(e.name, e.message);
  }
}
