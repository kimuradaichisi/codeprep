import { describe, expect, it, vi } from 'vitest';
import type { Project } from '../../src/features/repository-context/domain/Project';
import { MAX_SCAN_BYTES, handleScanFilesForSecrets, type SecretScanDependencies } from './SecretScanHandler';

const project: Project = { id: 'p1', name: 'app', rootPath: 'C:/app' };
const awsKey = 'AKIA' + 'ABCDEFGHIJKLMNOP';

const createDeps = (contents: Record<string, Uint8Array | undefined>): SecretScanDependencies => ({
  listProjects: vi.fn(async () => [project]),
  readFile: vi.fn(async (_p: Project, rel: string) => contents[rel]),
});

const files = (...paths: string[]) => ({ files: paths.map(relativePath => ({ projectId: 'p1', relativePath })) });

describe('handleScanFilesForSecrets', () => {
  it('reports sensitive file names and secrets in content with line numbers', async () => {
    const deps = createDeps({
      '.env': Buffer.from('A=1\n'),
      'src/config.ts': Buffer.from(`export const a = 1;\nconst key = "${awsKey}";\n`),
      'src/clean.ts': Buffer.from('export const ok = true;\n'),
    });
    const result = await handleScanFilesForSecrets(deps, files('.env', 'src/config.ts', 'src/clean.ts'));
    expect(result.findings).toEqual([
      { projectId: 'p1', relativePath: '.env', rule: 'env-file' },
      { projectId: 'p1', relativePath: 'src/config.ts', rule: 'aws-access-key', line: 2 },
    ]);
  });

  it('skips binary, oversized, unreadable files and unknown projects', async () => {
    const binary = Buffer.concat([Buffer.from(awsKey), Buffer.from([0, 1, 2])]);
    const huge = Buffer.alloc(MAX_SCAN_BYTES + 1, 0x61);
    const deps = createDeps({ 'img.bin': binary, 'huge.txt': huge, 'missing.ts': undefined });
    const value = { files: [...files('img.bin', 'huge.txt', 'missing.ts').files, { projectId: 'other', relativePath: 'x.ts' }] };
    await expect(handleScanFilesForSecrets(deps, value)).resolves.toEqual({ findings: [] });
  });

  it.each([undefined, {}, { files: [] }, { files: [{ projectId: 'p1' }] }])('rejects malformed request %j', async value => {
    await expect(handleScanFilesForSecrets(createDeps({}), value)).rejects.toThrow('Invalid secret scan request.');
  });
});
