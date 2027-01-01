// `std/fs`, the calls that change a path without reading it (docs/STD.md §5): `rename`, `symlink`,
// `chmod`, `access` and `lstat`. The scratch directory carries the pid, so messages are masked.
import {
  access,
  chmod,
  exists,
  lstat,
  mkdir,
  readText,
  rename,
  rmdir,
  stat,
  symlink,
  unlink,
  writeText,
} from "std/fs";
import { join } from "std/path";
import { pid } from "std/process";

const dir = join("/tmp", `stator_std_fs_change_${pid()}`);

function attempt(label: string, body: () => void): void {
  try {
    body();
    console.log(label + ": no throw");
  } catch (e) {
    if (e instanceof Error) {
      console.log(label + ": " + e.message.replaceAll(dir, "<dir>").replaceAll("\u0000", "\\0"));
    }
  }
}

mkdir(dir);
const from = join(dir, "from.txt");
const to = join(dir, "to.txt");
writeText(from, "first");
writeText(to, "second");
rename(from, to);
console.log(exists(from), readText(to));
attempt("rename missing", () => rename(from, to));
attempt("rename over a directory", () => rename(to, dir));

const link = join(dir, "link");
symlink("to.txt", link);
const itself = lstat(link);
const target = stat(link);
console.log(itself.isSymbolicLink, itself.isFile, itself.size);
console.log(target.isSymbolicLink, target.isFile, target.size);
console.log(lstat(to).isFile, lstat(dir).isDirectory);
attempt("symlink over a link", () => symlink("to.txt", link));
attempt("lstat missing", () => lstat(from));

access(to);
access(to, 6);
chmod(to, 0o600);
attempt("access to execute", () => access(to, 1));
chmod(to, 0o700);
attempt("access to execute", () => access(to, 1));
attempt("access missing", () => access(from));
attempt("access with a bad mode", () => access(to, 8));
attempt("chmod missing", () => chmod(from, 0o600));
attempt("chmod out of range", () => chmod(to, 0o10000));

// A NUL is refused in either path, never a cut.
attempt("rename from a NUL", () => rename(to + "\u0000x", from));
attempt("rename to a NUL", () => rename(to, from + "\u0000x"));
attempt("symlink with a NUL", () => symlink("a\u0000b", from));
attempt("lstat with a NUL", () => lstat(to + "\u0000x"));
console.log(readText(link));

unlink(link);
unlink(to);
rmdir(dir);
