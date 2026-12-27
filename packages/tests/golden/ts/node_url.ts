// node:url — pathToFileURL / fileURLToPath (plan.md §11c T11.6, issue #393).
import { URL, fileURLToPath, pathToFileURL } from 'node:url';

console.log(typeof pathToFileURL, typeof fileURLToPath);
const fileUrl = pathToFileURL('/home/user/example.txt');
console.log(fileUrl instanceof URL, fileUrl.href);
console.log(fileURLToPath(fileUrl.href));
console.log(fileURLToPath('file:///home/user/a%20b'));
// A relative path resolves against the working directory instead of naming a host; dot segments
// and doubled slashes go, and a trailing slash stays (the output must not depend on the cwd).
const relative = pathToFileURL('sub/file.txt').href;
console.log(relative.startsWith('file:///'), relative.endsWith('/sub/file.txt'));
console.log(pathToFileURL('/a//b/../c/').href);
console.log(pathToFileURL('/a/./b').href);
console.log(fileURLToPath('file:///a/b/../c'));
console.log(fileURLToPath('file:///a/%2e%2e/b/.'));
