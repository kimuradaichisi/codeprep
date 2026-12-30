/*
 * Independent verification of Redmine #20 (claude-qa): real files, real git, real file lists.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ listed: [] as string[], root: '', findFiles: 0 }));
vi.mock('electron', () => ({ clipboard: { readText: () => '' }, app: { getPath: () => '' }, ipcMain: { handle: () => undefined } }));
vi.mock('vscode', () => {
  class RelativePattern {}
  return {
    RelativePattern,
    window: {},
    Uri: { file: (fsPath: string) => ({ fsPath, path: fsPath }) },
    workspace: {
      getConfiguration: () => ({ get: (_key: string, fallback: unknown) => fallback }),
      asRelativePath: (uri: { fsPath: string }) => uri.fsPath.slice(state.root.length + 1),
      findFiles: async () => {
        state.findFiles += 1;
        return state.listed.map((p) => ({ fsPath: `${state.root}\\${p.replace(/\//g, '\\')}`, path: '' }));
      },
    },
  };
});

import { OutputCommands, type OutputCommandsDeps } from '../../../src/commands/OutputCommands';
import { VSCodeWorkspaceRepository } from '../../../src/features/selection/infrastructure/VSCodeWorkspaceRepository';
import { WorkspaceExcludeProvider } from '../../../src/features/selection/infrastructure/WorkspaceExcludeProvider';
import { fail, ok } from '../../../src/shared/domain/Result';
import { handleDiscoverFiles, handleGenerateOutput } from '../DesktopAnalysisHandlers';
import { createDesktopMainServices } from '../DesktopComposition';

const MAIN = 'src/app/main.ts';
const DEPENDENCIES = ['src/app/data.json', 'src/app/esm.ts', 'src/app/lib/index.ts', 'src/app/reexport.tsx', 'src/app/types.d.ts', 'src/app/util.ts', 'src/index.ts'];
const FILES: Record<string, string> = {
  [MAIN]: [
    "import { u } from './util';",
    "import { l } from './lib';",
    "import { e } from './esm.js';",
    "import type { T } from './types';",
    "import d from './data.json';",
    "export * from './reexport';",
    "import { up } from '..';",
    "import { m } from './missing';",
    "import { o } from '../../../outside/config';",
    '',
  ].join('\n'),
  'outside/config.ts': 'export const o = 1;\n',
  ...Object.fromEntries(DEPENDENCIES.map((path) => [path, path.endsWith('.json') ? '{}\n' : 'export {};\n'])),
};

const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=qa', '-c', 'user.email=qa@example.invalid', ...args], { cwd: state.root });

beforeAll(() => {
  state.root = realpathSync.native(mkdtempSync(join(tmpdir(), 'codeprep-qa20-')));
  for (const [path, content] of Object.entries(FILES)) {
    mkdirSync(dirname(join(state.root, path)), { recursive: true });
    writeFileSync(join(state.root, path), content);
  }
  git('init', '--quiet');
  git('config', 'core.autocrlf', 'false');
  git('add', '-A');
  git('commit', '--quiet', '-m', 'init');
  writeFileSync(join(state.root, MAIN), `${FILES[MAIN]}// changed\n`);
  writeFileSync(join(state.root, 'src/index.ts'), 'export {};\n// changed\n');
  state.listed = Object.keys(FILES);
});
afterAll(() => rmSync(state.root, { recursive: true, force: true }));

const project = () => ({ id: 'p', name: 'p', rootPath: state.root });
const registry = () => ({ getByIds: async () => [project()], list: async () => [project()] }) as unknown as Parameters<typeof handleGenerateOutput>[0];
const output = (includeDependencies: boolean, services = createDesktopMainServices()) =>
  handleGenerateOutput(registry(), {
    candidates: [{ projectId: 'p', relativePath: MAIN, reasons: ['pathAffinity'], excluded: false }],
    format: 'markdown', packMode: 'full', includeDependencies, maxFileSizeKB: 500, tokenLimit: 100000,
  }, services);
const namedIn = (text: string): string[] => Object.keys(FILES).filter((path) => text.includes(path)).sort();

describe('#20 Desktop output', () => {
  it('takes in exactly the existing dependencies', async () => {
    expect(namedIn((await output(true)).preview)).toEqual([...DEPENDENCIES, MAIN].sort());
  });

  it('adds nothing and lists nothing when dependencies are off', async () => {
    const services = createDesktopMainServices();
    const list = vi.spyOn(services.files, 'list');

    expect(namedIn((await output(false, services)).preview)).toEqual([MAIN]);
    expect(list).not.toHaveBeenCalled();
  });
});

describe('#20 candidate discovery from the git diff', () => {
  it('adds exactly the existing dependencies and lists the project a fixed number of times', async () => {
    const services = createDesktopMainServices();
    const list = vi.spyOn(services.files, 'list');
    const result = await handleDiscoverFiles(registry(), { projectIds: ['p'], recipe: { kind: 'gitDiff' } }, services);

    expect(result.candidates.map((c) => c.relativePath).sort()).toEqual([...DEPENDENCIES, MAIN].sort());
    expect(list.mock.calls.length).toBeLessThanOrEqual(1);
  });
});

describe('#20 VS Code extension output', () => {
  it('takes in exactly the existing dependencies with the real workspace list', async () => {
    vi.spyOn(WorkspaceExcludeProvider.prototype, 'getExcludePattern').mockResolvedValue('');
    const fileSystem = {
      getFileSize: async (p: string) => { try { return ok(statSync(p).size); } catch { return fail(new Error('missing')); } },
      readFile: async (p: string) => { try { return ok(readFileSync(p, 'utf8')); } catch { return fail(new Error('missing')); } },
    };
    const commands = new OutputCommands({ root: state.root, fileSystem, workspaceRepo: new VSCodeWorkspaceRepository(state.root) } as unknown as OutputCommandsDeps);
    const run = commands as unknown as { processFiles(paths: string[], options: unknown): Promise<{ path: string }[]> };

    const files = await run.processFiles([MAIN, 'src/app/util.ts'], { includeDependencies: true });

    expect(files.map((f) => f.path).sort()).toEqual([...DEPENDENCIES, MAIN].sort());
    expect(state.findFiles).toBe(1);
  });
});
