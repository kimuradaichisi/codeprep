import { describe, expect, it, vi } from 'vitest';
import type { Project } from '../../src/features/repository-context/domain/Project';
import {
  buildZipDialogOptions,
  saveSelectedFilesZip,
  toSaveFilesZipRequest,
  type FilesZipDependencies,
} from './SelectedFilesZipSaver';

const alpha: Project = { id: 'aaaaaaaa-1111', name: 'alpha', rootPath: 'C:/alpha' };
const beta: Project = { id: 'bbbbbbbb-2222', name: 'beta', rootPath: 'C:/beta' };
const alphaTwin: Project = { id: 'cccccccc-3333', name: 'alpha', rootPath: 'D:/alpha' };

const entryNames = (zip: Uint8Array): readonly string[] => {
  const buffer = Buffer.from(zip);
  const names: string[] = [];
  let at = buffer.readUInt32LE(buffer.length - 6);
  while (buffer.readUInt32LE(at) === 0x02014b50) {
    const length = buffer.readUInt16LE(at + 28);
    names.push(buffer.subarray(at + 46, at + 46 + length).toString('utf8'));
    at += 46 + length;
  }
  return names;
};

const createDeps = (projects: readonly Project[], unreadable: readonly string[] = []) => {
  const written: { path?: string; data?: Uint8Array } = {};
  const deps: FilesZipDependencies = {
    listProjects: vi.fn(async () => projects),
    readFile: vi.fn(async (_p: Project, rel: string) => unreadable.includes(rel) ? undefined : Buffer.from(`content:${rel}`)),
    showSaveDialog: vi.fn(async () => ({ canceled: false, filePath: 'C:/out/files.zip' })),
    writeFile: vi.fn(async (path: string, data: Uint8Array) => { written.path = path; written.data = data; }),
    now: () => new Date(2026, 11, 21, 9, 5, 7),
  };
  return { deps, written };
};

describe('toSaveFilesZipRequest', () => {
  it('accepts a list of file references', () => {
    const value = { files: [{ projectId: 'p', relativePath: 'a.ts' }] };
    expect(toSaveFilesZipRequest(value)).toEqual(value);
  });

  it('accepts an optional README and rejects non-string or oversized ones', () => {
    const files = [{ projectId: 'p', relativePath: 'a.ts' }];
    expect(toSaveFilesZipRequest({ files, readme: '# hi' })).toEqual({ files, readme: '# hi' });
    expect(toSaveFilesZipRequest({ files, readme: '' })).toEqual({ files });
    expect(() => toSaveFilesZipRequest({ files, readme: 1 })).toThrow('Invalid save zip request.');
    expect(() => toSaveFilesZipRequest({ files, readme: 'x'.repeat(1_000_001) })).toThrow('Invalid save zip request.');
  });

  it.each([undefined, null, {}, { files: [] }, { files: [{ projectId: '', relativePath: 'a' }] }, { files: [{ projectId: 'p' }] }, { files: 'a' }])(
    'rejects malformed input %j',
    value => expect(() => toSaveFilesZipRequest(value)).toThrow('Invalid save zip request.'),
  );
});

describe('buildZipDialogOptions', () => {
  it('suggests a timestamped zip file name', () => {
    const options = buildZipDialogOptions(new Date(2026, 11, 21, 9, 5, 7));
    expect(options.defaultPath).toBe('codeprep-files-20261221-090507.zip');
    expect(options.filters).toEqual([{ name: 'ZIP Archives', extensions: ['zip'] }]);
  });
});

describe('saveSelectedFilesZip', () => {
  it('keeps relative paths without a prefix for a single project', async () => {
    const { deps, written } = createDeps([alpha]);
    const result = await saveSelectedFilesZip(deps, { files: [{ projectId: alpha.id, relativePath: 'src\\a.ts' }, { projectId: alpha.id, relativePath: 'README.md' }] });
    expect(result).toEqual({ status: 'saved', filePath: 'C:/out/files.zip', fileCount: 2, skippedPaths: [] });
    expect(written.path).toBe('C:/out/files.zip');
    expect(entryNames(written.data ?? new Uint8Array())).toEqual(['src/a.ts', 'README.md']);
  });

  it('prefixes entries with project names and disambiguates duplicate names', async () => {
    const { deps, written } = createDeps([alpha, beta, alphaTwin]);
    await saveSelectedFilesZip(deps, { files: [
      { projectId: alpha.id, relativePath: 'a.ts' },
      { projectId: beta.id, relativePath: 'b.ts' },
      { projectId: alphaTwin.id, relativePath: 'c.ts' },
    ] });
    expect(entryNames(written.data ?? new Uint8Array())).toEqual(['alpha-aaaaaaaa/a.ts', 'beta/b.ts', 'alpha-cccccccc/c.ts']);
  });

  it('reports unreadable files and unknown projects as skipped', async () => {
    const { deps } = createDeps([alpha], ['missing.ts']);
    const result = await saveSelectedFilesZip(deps, { files: [
      { projectId: alpha.id, relativePath: 'a.ts' },
      { projectId: alpha.id, relativePath: 'missing.ts' },
      { projectId: 'unknown', relativePath: 'x.ts' },
    ] });
    expect(result).toMatchObject({ status: 'saved', fileCount: 1 });
    expect(result.status === 'saved' && result.skippedPaths).toEqual(['missing.ts', 'x.ts']);
  });

  it('adds README_FOR_LLM.md first and moves it aside when a selected file already uses the name', async () => {
    const { deps, written } = createDeps([alpha]);
    await saveSelectedFilesZip(deps, { files: [{ projectId: alpha.id, relativePath: 'a.ts' }], readme: '# readme' });
    expect(entryNames(written.data ?? new Uint8Array())).toEqual(['README_FOR_LLM.md', 'a.ts']);

    await saveSelectedFilesZip(deps, { files: [{ projectId: alpha.id, relativePath: 'README_FOR_LLM.md' }], readme: '# readme' });
    expect(entryNames(written.data ?? new Uint8Array())).toEqual(['_codeprep/README_FOR_LLM.md', 'README_FOR_LLM.md']);
  });

  it('deduplicates repeated selections', async () => {
    const { deps, written } = createDeps([alpha]);
    await saveSelectedFilesZip(deps, { files: [{ projectId: alpha.id, relativePath: 'a.ts' }, { projectId: alpha.id, relativePath: 'a.ts' }] });
    expect(entryNames(written.data ?? new Uint8Array())).toEqual(['a.ts']);
  });

  it('fails before opening the dialog when nothing is readable', async () => {
    const { deps } = createDeps([alpha], ['a.ts']);
    await expect(saveSelectedFilesZip(deps, { files: [{ projectId: alpha.id, relativePath: 'a.ts' }] })).rejects.toThrow('None of the selected files could be read.');
    expect(deps.showSaveDialog).not.toHaveBeenCalled();
  });

  it('returns cancelled without writing when the dialog is cancelled', async () => {
    const { deps } = createDeps([alpha]);
    vi.mocked(deps.showSaveDialog).mockResolvedValue({ canceled: true });
    await expect(saveSelectedFilesZip(deps, { files: [{ projectId: alpha.id, relativePath: 'a.ts' }] })).resolves.toEqual({ status: 'cancelled' });
    expect(deps.writeFile).not.toHaveBeenCalled();
  });
});
