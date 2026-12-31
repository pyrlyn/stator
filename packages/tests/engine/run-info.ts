/* What a recorded engine benchmark says about the machine, the build and the environment it ran
 * in (bench.ts, startup.ts, steady.ts; docs/ENGINE.md §4). */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { arch, cpus, loadavg, platform, release } from 'node:os';
import { nodePath } from '../support/node-path.ts';
import { REPO } from './binary.ts';

/** Every timed run overrides these: a trace, a collector check or a Node flag left in the shell
 * must not reach one engine and not the other. */
export const ENV_OVERRIDES = {
  NODE_OPTIONS: '',
  JSRT_GC_TRACE: '0',
  JSRT_GC_VERIFY: '0',
  JSRT_GC_STRESS: '0',
  STATOR_JIT_TRACE: '0',
} as const;

export const benchEnv: NodeJS.ProcessEnv = { ...process.env, ...ENV_OVERRIDES };

export function sha256(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function answer(command: string, args: readonly string[]): string {
  return execFileSync(command, args, { cwd: REPO, env: benchEnv, encoding: 'utf8' }).trim();
}

export function runInfo() {
  const node = nodePath();
  return {
    commit: answer('git', ['rev-parse', 'HEAD']),
    dirty: answer('git', ['status', '--porcelain']),
    cpu: cpus()[0]?.model ?? 'unknown',
    platform: platform(),
    arch: arch(),
    os: release(),
    loadBefore: loadavg(),
    node: answer(node, ['--version']),
    v8: answer(node, ['-p', 'process.versions.v8']),
    zig: answer('zig', ['version']),
    envOverrides: ENV_OVERRIDES,
  };
}
