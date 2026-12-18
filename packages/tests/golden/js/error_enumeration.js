// A standard error's `message` and `cause` are non-enumerable own properties and `name` is
// inherited, so no own-key walk sees them; `cause` is a property only when the options bag had one.
const e = new Error("plain");
console.log(Object.keys(e).length, JSON.stringify(e), JSON.stringify({ err: new TypeError("t") }));
for (const k in e) console.log("unexpected key", k);
console.log("cause" in e, "message" in e, Object.hasOwn(e, "cause"), Object.hasOwn(e, "message"));
console.log(JSON.stringify({ ...e }), Object.keys(Object.assign({}, e)).length);
console.log(Object.getOwnPropertyNames(e).filter((k) => k !== "stack").join(","));

const c = new RangeError("caused", { cause: 0 });
console.log("cause" in c, Object.hasOwn(c, "cause"), c.cause, Object.entries(c).length);
console.log(Object.getOwnPropertyNames(c).filter((k) => k !== "stack").join(","));

const x = new Error("extra");
x.code = "E_X";
console.log(Object.keys(x).join(","), JSON.stringify(x));
