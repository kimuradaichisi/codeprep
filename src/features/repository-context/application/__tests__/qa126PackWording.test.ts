/*
 * Independent verification of Redmine #126 (claude-qa).
 */
import { describe, expect, it, vi } from 'vitest';
import type { Project } from '../../domain/Project';
import type { BuildTaskContextUseCase } from '../context-pack/BuildTaskContextUseCase';
import { PrepareTaskContextUseCase } from '../context-pack/PrepareTaskContextUseCase';
import type { DiscoverEntryPointCandidatesUseCase } from '../discovery/DiscoverEntryPointCandidatesUseCase';
import type { EnrichEntryPointCandidatesUseCase } from '../discovery/EnrichEntryPointCandidatesUseCase';

const header = async (): Promise<string> => {
  const project: Project = { id: 'p', name: 'p', rootPath: 'D:/workspace' };
  const found = [['src/a.ts', 100, 90], ['src/b.ts', 20, 10]].map(([relativePath, score, supportScore]) => ({
    candidate: { projectId: 'p', relativePath, score, reasons: ['exactFilenameMatch'], matchedTerms: ['a'] },
    evidence: [],
    supportScore,
  }));
  const build = vi.fn().mockResolvedValue({ manifest: {}, content: '', warnings: [] });
  await new PrepareTaskContextUseCase({
    project,
    discoverUseCase: { execute: vi.fn().mockResolvedValue({ candidates: found.map((f) => f.candidate), warnings: [] }) } as unknown as DiscoverEntryPointCandidatesUseCase,
    enrichUseCase: { execute: vi.fn().mockResolvedValue(found) } as unknown as EnrichEntryPointCandidatesUseCase,
    buildContextUseCase: { execute: build } as unknown as BuildTaskContextUseCase,
  }).execute({ task: 'fix a' });
  return build.mock.calls[0]![0].renderHeader([{ relativePath: 'src/a.ts' }]);
};

describe('#126 the header of an automatic pack', () => {
  it('does not tell the reader to start at once or to read nothing more', async () => {
    expect(await header()).not.toMatch(/directly start|start implement|not required|not needed|no (additional|further|need)|そのまま|不要/i);
  });

  it('says that the needed files may not all be there', async () => {
    expect(await header()).toMatch(/not (a )?guaranteed|no guarantee|does not guarantee|may (be )?(missing|incomplete)|may not|might (not|be missing)|保証|不足|足りない/i);
  });

  it('still lists the included files', async () => {
    const text = await header();
    expect(text).toContain('<!-- CODEPREP_FAST_PACK_START -->');
    expect(text).toContain('- `src/a.ts`');
  });
});
