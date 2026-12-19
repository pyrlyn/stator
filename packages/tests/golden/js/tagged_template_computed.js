function receiver(obj) { console.log('receiver'); return obj; }
function key(name) {
  console.log('key', name);
  if (name === 'bad') throw new Error('key');
  return name;
}
function hole(n) { console.log('hole', n); return n; }
const owner = {
  prefix: 'ok',
  tag(s, value) { return this.prefix + s[0] + value + s.raw[1]; },
  other(s, value) { return value * 2; },
};
function apply(obj, name, n) { return receiver(obj)[key(name)]`:${hole(n)}!`; }
console.log(apply(owner, 'tag', 2), apply(owner, 'other', 3));
console.log(owner['tag']`#${4}.`);
console.log(owner[key('tag')]`#${5}.`);
try { owner[key('bad')]`${hole(6)}`; } catch (e) { console.log(e.message); }
try { apply(owner, 'missing', 7); } catch (e) { console.log(e.name); }
function fail() { throw new Error('late'); }
function replace(obj) { obj.tag = fail; return 8; }
function call(obj) { return obj[key('tag')]`${replace(obj)}${1}`; }
function add(s, a, b) { return a + b; }
console.log(call({tag: add}));

const getKey = {toString() { console.log('convert'); return 'tag'; }};
console.log(owner[getKey]`:${hole(9)}!`);
const throwing = { get tag() { throw new Error('getter'); } };
try { apply(throwing, 'tag', 10); } catch (e) { console.log(e.message); }

const throwsOnConvert = { toString() { throw new Error('conversion'); } };
const empty = { get ''() { console.log('unexpected'); return 0; } };
try { empty[throwsOnConvert]`${hole(11)}`; } catch (e) { console.log(e.message); }
