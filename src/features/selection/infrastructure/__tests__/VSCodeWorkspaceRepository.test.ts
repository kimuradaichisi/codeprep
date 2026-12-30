import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as vscode from 'vscode';
import { VSCodeWorkspaceRepository } from '../VSCodeWorkspaceRepository';

vi.mock('vscode', () => ({
    workspace: {
        getConfiguration: vi.fn(),
        findFiles: vi.fn(),
        fs: { readFile: vi.fn() }
    },
    Uri: {
        file: (p: string) => ({ fsPath: p, scheme: 'file' }),
    },
    RelativePattern: class {
        constructor(public base: string, public pattern: string) { }
    }
}));

vi.mock('../../../../utils/path', () => ({
    getRelativePath: vi.fn((root, target) => target.replace(root + '/', '')),
    normalizePath: vi.fn((p: string) => p.replace(/\\/g, '/')),
}));

describe('VSCodeWorkspaceRepository (.gitignore integration)', () => {
    const mockRoot = '/mock/root';
    let repository: VSCodeWorkspaceRepository;

    beforeEach(() => {
        vi.clearAllMocks();
        repository = new VSCodeWorkspaceRepository(mockRoot);
        (vscode.workspace.getConfiguration as any).mockReturnValue({
            get: vi.fn((key: string, def: any) => def),
        });
    });

    const found = (...files: string[]) =>
        (vscode.workspace.findFiles as ReturnType<typeof vi.fn>).mockResolvedValue(
            files.map((file) => ({ scheme: 'file', fsPath: `${mockRoot}/${file}`, path: `${mockRoot}/${file}` })),
        );

    it('drops the files .gitignore names from what findFiles returns', async () => {
        const gitignore = new TextEncoder().encode('secret-notes.txt\n');
        (vscode.workspace.fs.readFile as ReturnType<typeof vi.fn>).mockResolvedValue(gitignore);
        found('secret-notes.txt', 'src/index.ts');

        expect(await repository.getAllFiles()).toEqual(['src/index.ts']);
        expect(await repository.getFilesUnder('src')).toEqual(['src/index.ts']);
    });

    it('rootUri を渡した場合に RelativePattern に rootUri を指定しファイルを解決すること', async () => {
        const mockRemoteUri: any = {
            scheme: 'vscode-remote',
            authority: 'wsl+Ubuntu',
            path: '/home/user/project',
            fsPath: '\\home\\user\\project'
        };
        const repo = new VSCodeWorkspaceRepository('/home/user/project', mockRemoteUri);
        let capturedPattern: any = undefined;
        (vscode.workspace.findFiles as any).mockImplementation((pattern: any) => {
            capturedPattern = pattern;
            return Promise.resolve([
                { scheme: 'vscode-remote', path: '/home/user/project/src/index.ts', fsPath: '/home/user/project/src/index.ts' }
            ]);
        });

        const files = await repo.getAllFiles();
        expect(capturedPattern.base).toBe(mockRemoteUri);
        expect(files).toContain('src/index.ts');
    });
});

