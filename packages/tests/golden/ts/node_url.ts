// node:url — pathToFileURL / fileURLToPath (plan.md §11c T11.6, issue #393).
import { URL, fileURLToPath, pathToFileURL } from 'node:url';

console.log(typeof pathToFileURL, typeof fileURLToPath);
const fileUrl = pathToFileURL('/home/user/example.txt');
console.log(fileUrl instanceof URL, fileUrl.href);
console.log(fileURLToPath(fileUrl.href));
console.log(fileURLToPath('file:///home/user/a%20b'));
