import { describe, expect, it, vi } from 'vitest';
import type { Project } from '../../../domain/Project';
import type { RipgrepPort } from '../../ports';
import { mapWithLimit } from '../mapWithLimit';
import { TextCandidateSource } from '../TextCandidateSource';

const project: Project = { id: 'p', name: 'p', rootPath: '/repo' };
const later = <T>(value: T, ms: number): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(value), ms));

describe('mapWithLimit', () => {
  it('keeps the order of the items and runs at most the limit at a time', async () => {
    let running = 0;
    let most = 0;

    const results = await mapWithLimit([30, 1, 20, 1, 10], 2, async (ms) => {
      most = Math.max(most, ++running);
      await later(undefined, ms);
      running -= 1;
      return ms;
    });

    expect(results).toEqual([30, 1, 20, 1, 10]);
    expect(most).toBe(2);
  });

  it('does nothing for no items', async () => {
    await expect(mapWithLimit([], 4, async () => 1)).resolves.toEqual([]);
  });
});

describe('TextCandidateSource searching terms at the same time', () => {
  it('lists the evidence in the order of the terms, also when a later search ends first or one fails', async () => {
    const search = vi.fn(async (_project: Project, term: string) => {
      if (term === 'broken') throw new Error('rg failed');
      return later({ matches: [{ relativePath: `${term}.ts` }] }, term === 'slow' ? 20 : 1);
    });

    const found = await new TextCandidateSource({ search } as unknown as RipgrepPort)
      .discover(project, ['slow', 'broken', 'fast']);

    expect(found.map((evidence) => evidence.matchedTerm)).toEqual(['slow', 'fast']);
  });
});
