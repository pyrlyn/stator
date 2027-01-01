// @mode: js
// @verdict: static
// SUBSET.md: import … from 'std/fs'

import { access, chmod, lstat, rename, symlink } from "std/fs";

const root = lstat("/");
access("/", 4);
console.log(root.isDirectory, root.isSymbolicLink, chmod.length, rename.length, symlink.length);
