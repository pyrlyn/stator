import { value } from "./esm.mjs";
import required = require("./esm.mjs");
import common = require("./common.cjs");
type Inline = import("./esm.mjs").Shape;
const wrong: string = value;
export { required, common, wrong };
export type { Inline };
