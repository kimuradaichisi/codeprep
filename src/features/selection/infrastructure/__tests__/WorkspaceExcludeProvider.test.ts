/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as vscode from 'vscode';
import { WorkspaceExcludeProvider } from '../WorkspaceExcludeProvider';

vi.mock('vscode', () => ({
  Uri: { file: vi.fn((p: string) => ({ fsPath: p, path: p })) },
  workspace: {
    getConfiguration: vi.fn(),
    fs: { readFile: vi.fn() },
  },
}));

describe('WorkspaceExcludeProvider', () => {
  const root = 'C:/workspace/project';
  let provider: WorkspaceExcludeProvider;

  beforeEach(() => {
    vi.clearAllMocks();
    provider = new WorkspaceExcludeProvider(root);
  });

  const useSettings = (useGitignore: boolean, gitignore: string) => {
    vi.mocked(vscode.workspace.getConfiguration).mockReturnValue({
      get: vi.fn((key: string, def: unknown) => (key === 'useGitignore' ? useGitignore : def)),
    } as unknown as vscode.WorkspaceConfiguration);
    vi.mocked(vscode.workspace.fs.readFile).mockResolvedValue(new TextEncoder().encode(gitignore));
  };

  it('getIgnoreFilter: git を使えない場合も、ファイル名、パス付き、/ 始まりの行を除外すること', async () => {
    useSettings(true, 'secret-notes.txt\nsrc/lit.ts\n/rooted\ngen/\ncache\n*.log\ntmpdir/\n');

    const isIgnored = await provider.getIgnoreFilter();

    const ignored = ['secret-notes.txt', 'src/lit.ts', 'rooted/c.ts', 'gen/a.ts', 'x/cache/a.ts', 'a/b.log', 'tmpdir/a'];
    expect(ignored.filter((file) => !isIgnored(file))).toEqual([]);
    expect(['x/src/lit.ts', 'x/rooted/c.ts', 'src/index.ts', 'gen.ts'].filter((file) => isIgnored(file))).toEqual([]);
  });

  it('getIgnoreFilter: useGitignore が無効なら何も除外しないこと', async () => {
    useSettings(false, 'secret-notes.txt\n');

    expect((await provider.getIgnoreFilter())('secret-notes.txt')).toBe(false);
  });

  it('getExcludePattern: デフォルトと設定とgitignoreを統合したパターンを返すこと', async () => {
    vi.mocked(vscode.workspace.getConfiguration).mockReturnValue({
      get: vi.fn((key: string, def: unknown) => {
        if (key === 'exclude') return ['**/custom-exclude/**'];
        if (key === 'useGitignore') return true;
        return def;
      }),
    } as any);

    const pattern = await provider.getExcludePattern();
    expect(pattern).toBeDefined();
    expect(pattern).toContain('custom-exclude');
    expect(pattern).toContain('node_modules');
  });

  it('getExcludePattern: gitignore が読めなくてもデフォルトと設定のみで動作すること', async () => {
    vi.mocked(vscode.workspace.getConfiguration).mockReturnValue({
      get: vi.fn((key: string, def: unknown) => def),
    } as any);
    vi.mocked(vscode.workspace.fs.readFile).mockRejectedValue(new Error('ENOENT'));

    const pattern = await provider.getExcludePattern();
    expect(pattern).toBeDefined();
    expect(pattern).toContain('node_modules');
  });
});
