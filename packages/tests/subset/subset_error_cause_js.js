// @mode: js
// @verdict: static
// ES2022 Error options: the constructor accepts `{ cause }`; `message` stays a fixed-shape read.

const root = new Error("inner");
const err = new Error("outer", { cause: root });
export const message = err.message;