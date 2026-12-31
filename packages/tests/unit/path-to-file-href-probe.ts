// Compare `pathToFileHref` (pyrlyn/stator#334) and `windowsPathToFileHref` (#539) with Node's
// `pathToFileURL` under the POSIX and the Windows rules. Same hook trick as
// `file-href-to-path-probe.ts`.
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'std/encoding') {
      return { url: pathToFileURL(join(HERE, 'std-encoding-shim.ts')).href, shortCircuit: true };
    }
    if (specifier === 'std/os') {
      return { url: pathToFileURL(join(HERE, 'std-os-shim.ts')).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const { pathToFileHref, windowsPathToFileHref } = await import(
  pathToFileURL(join(HERE, '..', '..', 'node', 'src', 'internal', 'url.ts')).href
);

/** Paths whose `file:` form Stator must match Node on byte-for-byte (issue #334: `\` was the gap). */
const PATHS: readonly string[] = [
  '/tmp/a\\b',
  '/tmp/foo bar',
  '/tmp/a"b',
  '/tmp/a#b',
  '/tmp/a%b',
  '/tmp/a<b',
  '/tmp/a>b',
  '/tmp/a?b',
  '/tmp/a[b',
  '/tmp/a]b',
  '/tmp/a^b',
  '/tmp/a`b',
  '/tmp/a{b',
  '/tmp/a|b',
  '/tmp/a}b',
  '/tmp/a~b',
];

/** Drive, relative and UNC paths, resolved against the working directory where they need one. */
const WINDOWS_PATHS: readonly string[] = [
  'C:\\x',
  'C:/x',
  'c:\\Users\\a b\\é%#?.txt',
  'C:\\a\nb',
  'C:\\a\\\\b',
  'C:\\a\\..\\b\\.\\c',
  'C:\\..\\x',
  'C:\\a\\',
  'C:/a/',
  'C:\\a%2e\\%2e%2e\\b',
  'C:\\a|b',
  'x',
  'sub\\..\\x y',
  '..\\x',
  '\\x',
  '///a/b',
  '',
  '\\\\server\\share\\file.txt',
  '\\\\SERVER\\share\\a b',
  '\\\\server\\share\\',
  '\\\\server\\',
  '\\\\server\\share\\..\\..\\x',
  '\\\\server\\a\\\\b',
  '\\\\server\\C|\\x',
  '\\\\localhost\\share\\x',
  '\\\\?\\C:\\x',
  '\\\\?\\UNC\\server\\share\\x',
  '\\\\.\\pipe\\x',
  '//server/share/../x',
  '//server//share/x',
  '//server/share',
  '//server',
  '//?/C:/x',
  '//./C:/x',
  '\\\\server',
  '\\\\?\\UNC\\server',
  '\\\\\\x',
];

/** Node answers these otherwise on another host: it compares the last character with that host's
 * own separator, and takes the drive from that host's working directory. */
const WINDOWS_HOST_PATHS: readonly string[] = ['C:\\', 'C:/', 'C:\\a\\..\\', '\\', 'Q:x'];

function answer(href: () => string): string {
  try {
    return href();
  } catch (error) {
    const failure = error as { name: string; code: string; message: string };
    return `${failure.name} [${failure.code}]: ${failure.message}`;
  }
}

const mismatches: string[] = [];
function compare(path: string, windows: boolean): void {
  const ours = answer(() =>
    windows ? windowsPathToFileHref(path, process.cwd()) : pathToFileHref(path),
  );
  const node = answer(() => pathToFileURL(path, { windows }).href);
  if (ours !== node) {
    mismatches.push(`${JSON.stringify(path)}\n  ours ${ours}\n  node ${node}`);
  }
}

const windowsPaths =
  process.platform === 'win32' ? [...WINDOWS_PATHS, ...WINDOWS_HOST_PATHS] : WINDOWS_PATHS;
for (const path of PATHS) compare(path, false);
for (const path of windowsPaths) compare(path, true);

const total = PATHS.length + windowsPaths.length;
if (mismatches.length !== 0) {
  console.error(`${mismatches.length} of ${total} paths differ:\n${mismatches.join('\n')}`);
  process.exit(1);
}

console.log(`pathToFileHref matches pathToFileURL for ${total} paths`);
