const raw = String.raw;
console.log(String.raw.name, String.raw.length, raw === String['raw']);
console.log(String.raw`a\n${1}:\u0041`, raw`\xZZ${false}`);
console.log(String['raw']`${null}${undefined}😀`, raw === String.raw);
function part(label) {
  console.log('evaluate', label);
  return { toString() { console.log('convert', label); return label; } };
}
console.log(String.raw`<${part('x')}:${part('y')}>`);
console.log(String.raw({ raw: ['a', 'b', 'c'] }, 1));
console.log(String['raw']({ raw: ['x', 'y'] }, 'z'));
console.log(raw({ raw: 'ab' }, '-', 'unused'), raw({ raw: [] }, 42));
try {
  console.log(String.raw`${{ toString() { throw new Error('stop'); } }}${part('later')}`);
} catch (e) { console.log(e.message); }
try { raw({ raw: null }); } catch (e) { console.log(e.name, e.message); }
const segments = {
  get length() { console.log('length'); return 2.9; },
  get '0'() { console.log('first'); return 'A'; },
  get '1'() { console.log('second'); return 'B'; }
};
const holder = { get raw() { console.log('raw'); return segments; } };
console.log(raw(holder, part('middle')));
console.log(raw({ raw: { length: -1 } }), raw({ raw: { length: 2 } }));
