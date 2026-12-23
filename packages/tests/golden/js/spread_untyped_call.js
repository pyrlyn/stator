// The keys of a value that a replaceable prototype method returns are known only at run time.
function Preset() {
  this.level = 1;
}
Preset.prototype.options = function () {
  return { level: 1, name: 'fast' };
};

const direct = { ...new Preset().options(), extra: 2 };
console.log(direct, direct.name, direct.extra);

const held = new Preset().options();
const aliased = { extra: 3, ...held };
console.log(aliased, aliased.level);

Preset.prototype.options = function () {
  return { other: true };
};
console.log({ ...new Preset().options(), extra: 4 });
