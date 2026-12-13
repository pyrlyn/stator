/* Copy root globals the compiler loads by path beside dist/frontend (published statorc installs). */
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, '..');
const src = join(pkg, 'src', 'frontend', 'lib', 'stator.globals.d.ts');
const destDir = join(pkg, 'dist', 'frontend', 'lib');
const dest = join(destDir, 'stator.globals.d.ts');
mkdirSync(destDir, { recursive: true });
copyFileSync(src, dest);
