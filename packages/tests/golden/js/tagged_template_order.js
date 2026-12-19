function hole(n) {
  console.log('hole', n);
  if (n === 3) throw new Error('stop');
  return n;
}
function tag(parts, a, b) {
  console.log('tag', a, b);
  return a + b;
}
function choose() { console.log('choose'); return tag; }
console.log(choose()`a${hole(1)}b${hole(2)}`);
try { tag`${hole(3)}${hole(4)}`; } catch (e) { console.log(e.message); }
const owner = {
  label: 'receiver',
  tag(parts, n) { console.log(this.label, n); return parts[0]; },
};
console.log(owner.tag`x${hole(5)}`);
function fail() { throw new Error('tag'); }
try { fail`x`; } catch (e) { console.log(e.message); }
function replace(obj) { obj.tag = fail; return 6; }
function use(obj) { return obj.tag`before${replace(obj)}${7}`; }
console.log(use({tag}));
