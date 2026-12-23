/** The adapter runs in Node. Only source text and source positions cross into statorc-zig. */
import { resolve } from 'node:path';
import { locationRewrites } from '../frontend/location.ts';
import { BuildError } from '../support/diagnostics.ts';
import { sourceSegments } from '../support/sourcemap.ts';
import { bundledFrontend, bundlerChoice } from './bundler.ts';

function reply(body: object): void {
  process.stdout.write(JSON.stringify({ version: 1, ...body }));
}

async function prepare(entry: string, choice: string, node: boolean): Promise<void> {
  const { frontend, files, bundle } = await bundledFrontend(
    entry,
    'js',
    bundlerChoice(choice),
    node,
  );
  const { vendor, program } = frontend;
  const root = program.getSourceFile(resolve(entry).replace(/\\/g, '/'));
  if (bundle === undefined || vendor === undefined || root === undefined) {
    reply({});
    return;
  }
  const rewrites = node ? locationRewrites(program, root, vendor) : [];
  const overlay = new Map([...files, ...rewrites]);
  const lines = sourceSegments(bundle.map, vendor.map);
  reply({
    path: vendor.path,
    lines,
    inputs: bundle.inputs,
    files: Array.from(overlay, ([path, text]) => ({ path, text })),
  });
}

const [entry, choice, platform] = process.argv.slice(2);
if (entry !== undefined && choice !== undefined) {
  try {
    await prepare(entry, choice, platform === 'node');
  } catch (error) {
    if (!(error instanceof BuildError)) throw error;
    reply({ failure: { code: error.code, message: error.message } });
  }
}
