// The result of Object.assign is a dynamic-shape object whatever type the checker gives it, so a
// field read on it goes by name instead of loading a slot the object does not have.
const t = Object.assign({}, { q: 1 });
console.log(t.q);
const u = Object.assign({}, { q: 2, label: "u" });
console.log(u.q + 1, u.label);
