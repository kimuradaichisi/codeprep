/*
 * Shared setup of the independent checks for M8 (claude-qa).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { createCliContainer } from '../../cli/composition';
import type { McpContextContainer } from '../composition';
import { handleImpact, handleInspect, handleRelated } from '../tools/analysisTools';

const HANDLERS = { impact: handleImpact, inspect: handleInspect, related: handleRelated } as const;
type Command = keyof typeof HANDLERS;
export const NAMES = Object.keys(HANDLERS) as Command[];
export type Files = Readonly<Record<string, string>>;
export type Args = Readonly<{ targetType: 'symbol' | 'file'; target: string; file?: string }>;
type Located = { target?: { location?: { startLine: number } }; result?: Located };
type Output = Located & {
  impactCandidates?: readonly { path: string }[];
  candidates?: readonly { path: string }[];
  result?: { relations?: readonly { sourcePath: string; direction: string }[] };
};

export const makeRoot = (prefix: string) => mkdtempSync(join(tmpdir(), prefix));
export const removeRoot = (root: string) => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
export const write = (root: string, files: Files) => {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
};
export const git = (root: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=qa', '-c', 'user.email=qa@example.invalid', '-c', 'core.autocrlf=false', ...args], { cwd: root, stdio: 'pipe' });

export const viaMcp = async (root: string, name: Command, args: Args): Promise<Output> =>
  (await HANDLERS[name](createRepositoryContextContainer(root) as unknown as McpContextContainer, args as never)) as Output;
export const viaCli = async (root: string, name: Command, args: Args): Promise<Output> => {
  const { impactUseCase, inspectUseCase, relatedUseCase } = createCliContainer(root);
  return (await { impact: impactUseCase, inspect: inspectUseCase, related: relatedUseCase }[name].execute({ ...args } as never)) as unknown as Output;
};
const paths = (out: Output): string[] => [
  ...(out.impactCandidates ?? out.candidates ?? []).map((c) => c.path),
  ...(out.result?.relations ?? []).filter((r) => r.direction === 'incoming').map((r) => r.sourcePath),
];
export const lineOf = (out: Output) => (out.target ?? out.result?.target)?.location?.startLine;

/** For each command and entry point, whether `file` is among what is returned. */
export const shown = async (root: string, args: Args, file: string) => {
  const found: Record<string, boolean> = {};
  for (const name of NAMES) {
    found[`mcp:${name}`] = paths(await viaMcp(root, name, args)).includes(file);
    found[`cli:${name}`] = paths(await viaCli(root, name, args)).includes(file);
  }
  return found;
};
const all = (value: boolean) => Object.fromEntries(NAMES.flatMap((n) => [[`mcp:${n}`, value], [`cli:${n}`, value]]));
export const EVERYWHERE = all(true);
export const NOWHERE = all(false);
