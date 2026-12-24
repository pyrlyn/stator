function tag(strings, value) { return strings[0] + String(value); }
console.log(tag`n=${1}`);
function site(parts) { return parts; }
function same() { return site`abc`; }
const first = same();
console.log(first === same(), first !== site`abc`, first.raw === same().raw);
console.log(Array.isArray(first), Array.isArray(first.raw), first.raw !== first);
console.log(Object.isFrozen(first), Object.isFrozen(first.raw), Object.keys(first));
const marker = { id: 1 };
function inspect(strings, a, b) {
  console.log(strings.length, JSON.stringify(strings), JSON.stringify(strings.raw));
  console.log(a === marker, typeof b, b);
}
inspect`a\n${marker}${2}\u{1F600}`;
const bad = site`\unicode${0}\xZZ`;
console.log(bad[0] === undefined, bad[1] === undefined, bad.raw[0], bad.raw[1]);
