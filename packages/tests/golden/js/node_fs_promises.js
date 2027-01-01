// node:fs/promises in js mode under --node (#393): the bare specifier, the default export, untyped
// arguments crossing into the typed module, `then` chains and a failure read as a plain object.
import fs from 'fs/promises';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const dir = `/tmp/stator_node_fs_promises_js_${Date.now()}_${Math.floor(Math.random() * 1e9)}`;
const file = `${dir}/notes.txt`;
console.log(readFile === fs.readFile, typeof fs.stat);

async function main() {
  await mkdir(dir);
  await writeFile(file, ['alpha', 'beta'].join('\n'));
  const options = { encoding: 'utf8' };
  console.log((await readFile(file, options)).split('\n'));
  await readFile(file, 'utf8').then((text) => console.log(text.length));
  await fs.readFile(`${dir}/none`).catch((error) => console.log(error.code, error.syscall));
  try {
    await fs.rmdir(dir);
  } catch (error) {
    console.log(error.code);
  }
  await rm(dir, { recursive: true });
}

// The work of a call is done by the time it returns a promise, but its callback waits its turn.
void main().then(() => console.log('done'));
console.log('started');
