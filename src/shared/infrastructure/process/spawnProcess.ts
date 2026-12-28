/*
 * Copyright 2026 CodePrep Contributors
 */
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable } from 'node:stream';

export type ProcessOutput = Readonly<{ stdout: string; stderr: string; exitCode: number }>;

export type SpawnOptions = Readonly<{
  cwd: string;
  env?: NodeJS.ProcessEnv;
  signal?: AbortSignal;
}>;

const ABORTED: ProcessOutput = { stdout: '', stderr: '', exitCode: 1 };

/** Starts an executable without a shell and collects its output. */
export const spawnProcess = (executable: string, args: readonly string[], options: SpawnOptions): Promise<ProcessOutput> => {
  const { cwd, env, signal } = options;
  if (signal?.aborted) return Promise.resolve(ABORTED);
  return new Promise((resolve, reject) => {
    const child = spawn(executable, [...args], { cwd, env, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    collectOutput(child, resolve);
    child.on('error', reject);
    signal?.addEventListener('abort', () => { child.kill(); resolve(ABORTED); }, { once: true });
  });
};

const collectOutput = (child: ChildProcessByStdio<null, Readable, Readable>, resolve: (output: ProcessOutput) => void): void => {
  const stdout: Buffer[] = [];
  const stderr: Buffer[] = [];
  child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
  child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
  child.on('close', code => resolve({ stdout: decode(stdout), stderr: decode(stderr), exitCode: code ?? 1 }));
};

const decode = (chunks: readonly Buffer[]): string => Buffer.concat(chunks).toString('utf8');
