// node:fs, the synchronous members that change and examine a tree (plan.md §11c T11.6): append,
// read into a buffer, rename, chmod, access, lstat, symlink and rm. One scratch directory with a random name
// holds everything, and its name is masked because the two sides differ in it.
import {
  accessSync,
  appendFileSync,
  chmodSync,
  closeSync,
  constants,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import type { Dirent } from 'node:fs';
import { join } from 'node:path';

const dir = `/tmp/stator_node_fs_change_${Date.now()}_${Math.floor(Math.random() * 1e9)}`;
mkdirSync(dir);

interface Failure {
  readonly name: string;
  readonly code: string;
  readonly message: string;
}

function attempt(label: string, body: () => void): void {
  try {
    body();
    console.log(`${label}: no throw`);
  } catch (e) {
    const failure = e as Failure;
    console.log(`${label}: ${failure.name} ${failure.code} | ${failure.message.split(dir).join('<dir>')}`);
  }
}

function shown(view: Uint8Array): string {
  const parts: string[] = [];
  for (const byte of view) parts.push(`${byte}`);
  return parts.join(',');
}

const file = join(dir, 'log.txt');
appendFileSync(file, 'one\n');
appendFileSync(file, 'dHdvCg==', 'base64');
appendFileSync(file, new Uint8Array([51, 10]));
appendFileSync(file, 'é', { encoding: 'latin1' });
attempt('the four appends in order', () => {
  if (readFileSync(file, 'latin1') !== 'one\ntwo\n3\né') throw new Error('other contents');
});
attempt('append to a directory', () => appendFileSync(dir, 'x'));
attempt('append to an existing file', () => appendFileSync(file, 'x', { flag: 'ax' }));

const fd = openSync(file);
const into = new Uint8Array(6);
console.log(readSync(fd, into), shown(into));
console.log(readSync(fd, into, 2, 3), shown(into));
console.log(readSync(fd, into, { offset: 1, length: 2, position: 0 }), shown(into));
console.log(readSync(fd, into, 0, 6, null), readSync(fd, into, 0, 6, 100), readSync(fd, into, 0, 0));
attempt('read past the buffer', () => readSync(fd, into, 2, 5));
attempt('read a negative length', () => readSync(fd, into, 0, -1));
attempt('read at a negative offset', () => readSync(fd, into, -1, 1));
closeSync(fd);
attempt('read a closed descriptor', () => readSync(fd, into));

// More than `std` reads in one call.
const large = join(dir, 'large.bin');
const block = new Uint8Array(2_500_000);
for (let i = 0; i < block.length; i++) block[i] = i % 251;
block[2_499_999] = 9;
writeFileSync(large, block);
const whole = new Uint8Array(3_000_000);
const big = openSync(large);
console.log(readSync(big, whole), whole[1_048_576], whole[2_499_999], whole[2_500_000]);
closeSync(big);

const moved = join(dir, 'moved.txt');
writeFileSync(moved, 'replaced');
renameSync(file, moved);
console.log(existsSync(file), readFileSync(moved, 'latin1').length);
attempt('rename missing', () => renameSync(file, moved));

accessSync(moved);
accessSync(moved, constants.R_OK | constants.W_OK);
attempt('access missing', () => accessSync(file));
attempt('access with a bad mode', () => accessSync(moved, 8));
chmodSync(moved, 0o600);
attempt('not executable', () => accessSync(moved, constants.X_OK));
chmodSync(moved, '755');
attempt('executable', () => accessSync(moved, constants.X_OK));
attempt('chmod missing', () => chmodSync(file, 0o600));
attempt('chmod to text', () => chmodSync(moved, 'u+x'));
attempt('chmod to 888', () => chmodSync(moved, '888'));
attempt('chmod to -1', () => chmodSync(moved, -1));
attempt('chmod to 1.5', () => chmodSync(moved, 1.5));

console.log(lstatSync(moved).isFile(), lstatSync(dir).isDirectory(), lstatSync(moved).size);
console.log(lstatSync(file, { throwIfNoEntry: false }));
attempt('lstat missing', () => lstatSync(file));

const tree = join(dir, 'tree');
mkdirSync(join(tree, 'a', 'b'), { recursive: true });
writeFileSync(join(tree, 'a', 'f'), '1');
writeFileSync(join(tree, 'a', 'b', 'g'), '2');
attempt('rm a directory', () => rmSync(tree));
attempt('rm a directory by force', () => rmSync(tree, { force: true }));
console.log(readdirSync(tree).join(','));
rmSync(tree, { recursive: true });
attempt('rm missing', () => rmSync(tree));
attempt('rm missing by recursion', () => rmSync(tree, { recursive: true }));
attempt('rm missing by force', () => rmSync(tree, { force: true }));
attempt('rm below a file', () => rmSync(join(moved, 'x'), { force: true }));

// A link is removed itself: what it names stays, at the top and inside a removed tree.
const kept = join(dir, 'kept');
mkdirSync(kept);
writeFileSync(join(kept, 'precious'), 'data');
symlinkSync(kept, join(dir, 'link'));
symlinkSync('nowhere', join(dir, 'broken'));
const link = lstatSync(join(dir, 'link'));
console.log(link.isSymbolicLink(), link.isDirectory(), statSync(join(dir, 'link')).isDirectory());
const entries: Dirent[] = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isSymbolicLink());
console.log(entries.map((entry) => `${entry.name}:${entry.isDirectory()}`).join(','));
attempt('symlink over a file', () => symlinkSync('x', moved));
attempt('stat a broken link', () => statSync(join(dir, 'broken')));
mkdirSync(tree);
symlinkSync('../kept', join(tree, 'inner'));
rmSync(tree, { recursive: true });
rmSync(join(dir, 'link'), { recursive: true });
rmSync(join(dir, 'broken'));
console.log(readdirSync(kept).join(','), readdirSync(dir).sort().join(','));

rmSync(moved);
console.log(existsSync(tree), existsSync(moved), statSync(dir).isDirectory());
rmSync(dir, { recursive: true, force: true });
console.log(existsSync(dir));

console.log(constants.F_OK, constants.X_OK, constants.COPYFILE_EXCL, constants.S_IFMT, constants.S_IRWXU);
console.log(constants.S_IFREG, constants.S_IFDIR, constants.S_IFLNK, constants.S_IXOTH, constants.O_RDWR);
