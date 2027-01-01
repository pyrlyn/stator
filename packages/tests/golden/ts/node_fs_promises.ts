// node:fs/promises (#393): the promise forms of the node:fs members, one after another, with the
// rejection each failure gives. One scratch directory with a random name holds everything, and its
// name is masked because the two sides differ in it.
import promises, {
  access,
  appendFile,
  chmod,
  constants,
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  rmdir,
  stat,
  symlink,
  unlink,
  utimes,
  writeFile,
} from 'node:fs/promises';

const dir = `/tmp/stator_node_fs_promises_${Date.now()}_${Math.floor(Math.random() * 1e9)}`;

interface Failure {
  readonly name: string;
  readonly code: string;
  readonly syscall: string;
  readonly message: string;
}

async function attempt(label: string, work: Promise<unknown>): Promise<void> {
  try {
    await work;
    console.log(`${label}: fulfilled`);
  } catch (e) {
    const failure = e as Failure;
    const message = failure.message.split(dir).join('<dir>');
    console.log(`${label}: ${failure.name} ${failure.code} ${failure.syscall} | ${message}`);
  }
}

console.log((await mkdir(`${dir}/deep/er`, { recursive: true })) === dir);
console.log((await mkdir(`${dir}/deep/er`, { recursive: true })) === undefined);
const file = `${dir}/notes.txt`;
await writeFile(file, 'alpha\n');
await appendFile(file, 'beta\n');
await appendFile(file, new Uint8Array([51, 10]));
await appendFile(file, 'NAo=', { encoding: 'base64' });
console.log((await readFile(file, 'utf8')) === 'alpha\nbeta\n3\n4\n');
console.log((await readFile(file, { encoding: 'hex' })).length, (await readFile(file)).length);

const found = await stat(file);
console.log(found.isFile(), found.isDirectory(), found.size);
await utimes(file, 1000, new Date(2_000_000));
console.log((await stat(file)).mtimeMs);
await symlink('notes.txt', `${dir}/link`);
console.log((await lstat(`${dir}/link`)).isSymbolicLink(), (await stat(`${dir}/link`)).isFile());
console.log((await realpath(`${dir}/link`)) === (await realpath(file)));
await rename(file, `${dir}/moved.txt`);
await chmod(`${dir}/moved.txt`, '600');
await access(`${dir}/moved.txt`, constants.R_OK | constants.W_OK);
console.log((await readdir(dir)).sort().join(','));
const entries = await readdir(dir, { withFileTypes: true });
console.log(entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name));
await unlink(`${dir}/link`);

await attempt('read a missing file', readFile(file));
await attempt('read a missing file as text', readFile(file, 'utf8'));
await attempt('access a missing file', access(file));
await attempt('stat a missing file', stat(file));
await attempt('lstat a missing file', lstat(file));
await attempt('write into a missing directory', writeFile(`${dir}/none/x`, ''));
await attempt('append to a directory', appendFile(dir, 'x'));
await attempt('make an existing directory', mkdir(`${dir}/deep`));
await attempt('list a file', readdir(`${dir}/moved.txt`));
await attempt('remove a directory with entries', rmdir(`${dir}/deep`));
await attempt('remove an empty directory', rmdir(`${dir}/deep/er`));
await attempt('unlink a missing file', unlink(file));
await attempt('rename a missing file', rename(file, `${dir}/other`));
await attempt('chmod a missing file', chmod(file, 0o600));
await attempt('resolve a missing file', realpath(file));
await attempt('rm a missing file', rm(file));
await attempt('rm a missing file by force', rm(file, { force: true }));

// Calls made together all settle.
const sizes = await Promise.all(['moved.txt', 'moved.txt'].map((name) => promises.stat(`${dir}/${name}`)));
console.log(sizes.map((each) => each.size).join(','));

await rm(dir, { recursive: true });
await attempt('access the removed directory', access(dir));
