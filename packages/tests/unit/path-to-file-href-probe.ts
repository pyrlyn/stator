// Compare `pathToFileHref` with Node's `pathToFileURL` on POSIX (pyrlyn/stator#334). Same hook
// trick as `file-href-to-path-probe.ts`. CI runs this only under `NATIVE_ONLY` in node-url.test.ts.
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

const { pathToFileHref } = await import(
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

const mismatches: string[] = [];
for (const path of PATHS) {
  const ours = pathToFileHref(path);
  const node = pathToFileURL(path).href;
  if (ours !== node) {
    mismatches.push(`${JSON.stringify(path)}\n  ours ${ours}\n  node ${node}`);
  }
}

if (mismatches.length !== 0) {
  console.error(`${mismatches.length} of ${PATHS.length} paths differ:\n${mismatches.join('\n')}`);
  process.exit(1);
}

console.log(`pathToFileHref matches pathToFileURL for ${PATHS.length} paths`);
