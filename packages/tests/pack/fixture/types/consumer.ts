import { compile, type CompileResult } from 'statorc/api';
import type { Plugin } from 'vite';
import { adapter, stator } from 'vite-stator';

export const plugin: Plugin = stator({ entry: 'src/main.js', out: 'dist/hello' });
export const result: Promise<CompileResult> = compile({
  entry: 'main.ts',
  mode: 'js',
  bundler: adapter,
});
// @ts-expect-error `any` in place of a missing declaration would accept this.
export const wrong: Promise<CompileResult> = compile({ entry: 1, mode: 'ts' });
