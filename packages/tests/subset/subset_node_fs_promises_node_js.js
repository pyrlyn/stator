// @mode: js
// @verdict: dynamic
// @node: true
// SUBSET.md: node:fs/promises under --node — the bare specifier and the default export.

import fs from 'fs/promises';

fs.stat('/').then((found) => console.log(found.isDirectory()));
