import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GitCliClient } from '../GitCliClient';
import * as child_process from 'child_process';

vi.mock('child_process', () => ({
    execFile: vi.fn(),
}));

vi.mock('../../../../shared/infrastructure/process/resolveExecutable', () => ({
    resolveExecutable: vi.fn(() => '/usr/bin/git'),
}));

// Answers the safety inspection: the guard setting only, and no repository.
vi.mock('../../../../shared/infrastructure/process/spawnProcess', () => ({
    spawnProcess: vi.fn(async (_file: string, args: readonly string[]) => args.includes('config')
        ? { stdout: 'command\0codeprep.guard\n1\0', stderr: '', exitCode: 0 }
        : { stdout: '', stderr: 'fatal: not a git repository', exitCode: 128 }),
}));

vi.mock('util', () => ({
    promisify: (fn: any) => (...args: any[]) => new Promise((resolve, reject) => {
        fn(...args, (err: any, stdout: any, stderr: any) => {
            if (err) reject(err);
            else resolve({ stdout, stderr });
        });
    })
}));

vi.mock('vscode', () => ({
    workspace: {
        findFiles: vi.fn().mockResolvedValue([]),
        asRelativePath: vi.fn(uri => uri.fsPath)
    },
    Uri: {
        file: vi.fn(path => ({ fsPath: path }))
    }
}));

describe('GitCliClient', () => {
    let client: GitCliClient;

    beforeEach(() => {
        vi.clearAllMocks();
        client = new GitCliClient();
    });

    it('should return empty array when git output is empty', async () => {
        (child_process.execFile as any).mockImplementation((file: string, args: string[], opt: any, cb: (err: any, stdout: string, stderr: string) => void) => cb(null, '', ''));
        const result = await client.getModifiedFiles('/mock');
        expect(result.isSuccess).toBe(true);
        if (result.isSuccess) {
            expect(result.value).toEqual([]);
        }
    });

    it('should handle git exec errors and return Failure', async () => {
        const errorMessage = 'Fatal: Not a git repository';
        (child_process.execFile as any).mockImplementation((file: string, args: string[], opt: any, cb: (err: any, stdout: string, stderr: string) => void) => {
            cb(new Error(errorMessage), '', '');
        });

        const result = await client.getModifiedFiles('/mock');
        expect(result.isFailure).toBe(true);
        if (result.isFailure) {
            expect(result.error.message).toContain(errorMessage);
        }
    });

    it('should handle quoted paths and spaces', async () => {
        const mockStdout = ' M "path with space.ts"\n?? untracked.txt';
        (child_process.execFile as any).mockImplementation((file: string, args: string[], opt: any, cb: (err: any, stdout: string, stderr: string) => void) => cb(null, mockStdout, ''));
        const result = await client.getModifiedFiles('/mock');
        expect(result.isSuccess).toBe(true);
        if (result.isSuccess) {
            expect(result.value).toContain('path with space.ts');
            expect(result.value).toContain('untracked.txt');
        }
    });



    it('unstaged + staged の両方を結合する', async () => {
        const mockExec = vi.fn()
            .mockResolvedValueOnce({ stdout: 'unstaged diff' })
            .mockResolvedValueOnce({ stdout: 'staged diff' });

        const client = new GitCliClient(mockExec);

        const result = await client.getDiff('/repo');

        expect(result.isSuccess).toBe(true);

        if (!result.isSuccess) throw new Error();

        expect(result.value).toContain('unstaged diff');
        expect(result.value).toContain('staged diff');
    });

    it('passes each exclude path to git as one argument', async () => {
        const mockExec = vi.fn().mockResolvedValue({ stdout: '' });

        await new GitCliClient(mockExec).getDiff('/repo', ['my dir/a b.ts']);

        expect(mockExec).toHaveBeenNthCalledWith(2, ['diff', '--cached', '--', '.', ':(exclude)my dir/a b.ts'], { cwd: '/repo' });
    });

    it('starts the resolved git without a shell', async () => {
        (child_process.execFile as any).mockImplementation((file: string, args: string[], opt: any, cb: (err: any, stdout: string, stderr: string) => void) => cb(null, '', ''));

        await client.getModifiedFiles('/mock');

        expect(child_process.execFile).toHaveBeenCalledWith('/usr/bin/git', [
            '-c', 'core.fsmonitor=',
            '-c', 'core.hooksPath=/usr/bin/git/no-hooks',
            '-c', 'hook.post-index-change.enabled=false',
            '-c', 'hook.reference-transaction.enabled=false',
            '-c', 'hook.pre-auto-gc.enabled=false',
            '-c', 'log.showSignature=false',
            '-c', 'maintenance.auto=false',
            '-c', 'gc.auto=0',
            '-c', 'core.quotepath=false', 'status', '--porcelain',
        ], {
            cwd: '/mock',
            env: expect.objectContaining({ GIT_OPTIONAL_LOCKS: '0', GIT_CONFIG_COUNT: expect.any(String) }),
        }, expect.any(Function));
    });


});
