import { describe, expect, it, vi } from 'vitest';
import type { Project } from '../../../domain/Project';
import { GitCoChangeClient, parseGitCoChangeOutput } from '../GitCoChangeClient';
import type { ProcessRunner } from '../../search/RipgrepClient';

const project: Project = { id: 'p1', name: 'App', rootPath: 'C:\\repo' };

const runner = (run: ProcessRunner['run']): ProcessRunner => ({ run });

describe('parseGitCoChangeOutput', () => {
  it('counts valid co-changed project files and excludes the target', () => {
    const result = parseGitCoChangeOutput(
      '\x010123456\0\nsrc\\target.ts\0docs\\auth.md\0docs\\auth.md\0\x010123456789abcdef0123456789abcdef01234567\0\nsrc/target.ts\0docs/auth.md\0README.md\0',
      'src/target.ts',
      'C:\\repo',
    );

    expect(result).toEqual([
      { relativePath: 'docs/auth.md', count: 2 },
      { relativePath: 'README.md', count: 1 },
    ]);
  });

  it('ignores malformed, outside-root, and invalid paths', () => {
    expect(parseGitCoChangeOutput(
      '\x010123456\0\nsrc/target.ts\0../secret.md\0C:/other/out.md\0',
      'src/target.ts',
      'C:\\repo',
    )).toEqual([]);
  });

  it('rejects Windows absolute paths when the project root is POSIX-shaped', () => {
    expect(parseGitCoChangeOutput(
      '\x010123456\0\nsrc/target.ts\0C:/other/out.md\0',
      'src/target.ts',
      '/repo',
    )).toEqual([]);
  });

  it('keeps only document files and ignores malformed commit blocks', () => {
    expect(parseGitCoChangeOutput(
      '\x01not-a-commit\0\nsrc/target.ts\0docs/auth.md\0' +
      '\x010123456789abcdef0123456789abcdef01234567\0\nsrc/target.ts\0docs/auth.md\0src/config.ts\0README.md\0',
      'src/target.ts',
      'C:\\repo',
    )).toEqual([
      { relativePath: 'README.md', count: 1 },
      { relativePath: 'docs/auth.md', count: 1 },
    ]);
  });
});

describe('GitCoChangeClient', () => {
  it('uses argv, project cwd, and a bounded history', async () => {
    const run = vi.fn().mockResolvedValue({
      stdout: '\x010123456\0\nsrc/target.ts\0docs/auth.md\0', stderr: '', exitCode: 0,
    });
    const result = await new GitCoChangeClient(runner(run), 7).recommend(project, 'src/target.ts');

    expect(run).toHaveBeenCalledWith(
      'git', ['-c', 'core.quotepath=false', 'log', '-z', '--relative', '--no-diff-merges', '--name-only', '--format=%x01%H', '--max-count', '7'], 'C:\\repo',
    );
    expect(result).toEqual([{
      projectId: 'p1', relativePath: 'docs/auth.md', reason: {
        source: 'gitCoChange', score: 1, detail: 'Changed in 1 shared commit(s)',
      },
    }]);
  });

  it('returns empty recommendations when git fails or history is empty', async () => {
    const run = vi.fn().mockRejectedValue(new Error('git unavailable'));
    const result = await new GitCoChangeClient(runner(run)).recommend(project, 'src/target.ts');
    expect(result).toEqual([]);
  });

  it('returns empty recommendations for an empty git history', async () => {
    const run = vi.fn().mockResolvedValue({ stdout: '', stderr: '', exitCode: 0 });
    const result = await new GitCoChangeClient(runner(run)).recommend(project, 'src/target.ts');
    expect(result).toEqual([]);
  });
});