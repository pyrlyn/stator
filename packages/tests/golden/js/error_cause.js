const root = new Error("root");
const err = new Error("boom", { cause: root });
console.log(err.message);
console.log(err.cause === root);
console.log(err.cause.message);