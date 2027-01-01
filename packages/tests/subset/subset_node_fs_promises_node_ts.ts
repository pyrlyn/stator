// @mode: ts
// @verdict: dynamic
// @node: true
// SUBSET.md: node:fs/promises under --node — the promise forms of the node:fs members.

import fs, { stat } from 'node:fs/promises';

stat('/').then((found) => console.log(found.isDirectory(), typeof fs));
