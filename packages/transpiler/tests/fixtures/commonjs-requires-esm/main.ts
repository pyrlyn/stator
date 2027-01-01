import { value } from "./esm.mjs";
import * as ns from "./esm.mjs";
import type { Shape } from "./esm.mjs";
import type { Shape as Chosen } from "./esm.mjs" with { "resolution-mode": "import" };
import required = require("./esm.mjs");
import { value as fine } from "./common.cjs";
import "./esm.mjs";
export { value as again } from "./esm.mjs";
export type { Shape as Passed } from "./esm.mjs";
export * from "./esm.mjs";

type Inline = import("./esm.mjs").Shape;
type Allowed = import("./esm.mjs", { with: { "resolution-mode": "import" } }).Shape;
const lazy = import("./esm.mjs");
const wrong: string = value;

export { ns, required, fine, lazy, wrong };
export type { Shape, Chosen, Inline, Allowed };
