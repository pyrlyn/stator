import { near } from "./near.js";
import { near as bare } from "./near";
import { view } from "./view";
import { dir } from "./dir/index.js";
import { dir as folder } from "./dir";
import { dir as slashed } from "./dir/";
import "./near";
import { gone } from "./gone";
import { gone as named } from "./gone.js";
export { near as again } from "./near";
export * from "./dir";

type Inline = import("./near").near;
type Required = typeof import("./near", { with: { "resolution-mode": "require" } });
const lazy = import("./near");
// The same text means another file to `require`.
import folderModule = require("./dir");
const n: number = folderModule.dir;
const wrong: string = folderModule.dir;
declare const required: Required;
const alsoWrong: string = required.near;

export { near, bare, view, dir, folder, slashed, gone, named, lazy, n, wrong, alsoWrong };
export type { Inline };
