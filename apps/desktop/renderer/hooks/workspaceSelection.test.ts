import { describe, expect, it } from 'vitest';
import type { AnalyzedCandidate } from '../../../../src/features/repository-context/application/ports';
import { applyFileSelection, keyToFileRef } from './workspaceSelection';
import { initialWorkspaceState, type WorkspaceState } from './workspaceState';

const candidate = (relativePath: string, size?: number): AnalyzedCandidate => ({
  projectId: 'p1', relativePath, reasons: ['pathAffinity'], excluded: false, score: 0, size,
});

const stateWith = (patch: Partial<WorkspaceState>): WorkspaceState => ({ ...initialWorkspaceState, ...patch });

describe('applyFileSelection', () => {
  it('adds to the current selection without duplicating keys', () => {
    const state = stateWith({ candidates: [candidate('a.ts'), candidate('b.ts')], selectedKeys: ['p1:a.ts'] });
    const next = applyFileSelection(state, [{ projectId: 'p1', relativePath: 'a.ts' }, { projectId: 'p1', relativePath: 'b.ts' }], 'add');
    expect(next.selectedKeys).toEqual(['p1:a.ts', 'p1:b.ts']);
    expect(next.candidates).toHaveLength(2);
  });

  it('replaces the selection when asked', () => {
    const state = stateWith({ candidates: [candidate('a.ts'), candidate('b.ts')], selectedKeys: ['p1:a.ts'] });
    expect(applyFileSelection(state, [{ projectId: 'p1', relativePath: 'b.ts' }], 'replace').selectedKeys).toEqual(['p1:b.ts']);
  });

  it('brings files missing from the current candidates in from the project file list', () => {
    const state = stateWith({ candidates: [candidate('hit.ts')], projectFiles: [candidate('hit.ts'), candidate('other.ts', 120)] });
    const next = applyFileSelection(state, [{ projectId: 'p1', relativePath: 'other.ts' }, { projectId: 'p1', relativePath: 'other.ts' }], 'add');
    expect(next.candidates.map(c => c.relativePath)).toEqual(['hit.ts', 'other.ts']);
    expect(next.candidates[1].size).toBe(120);
    expect(next.selectedKeys).toEqual(['p1:other.ts']);
  });

  it('creates a minimal candidate when the file is not in the project list', () => {
    const next = applyFileSelection(stateWith({}), [{ projectId: 'p1', relativePath: 'src\\x.ts' }], 'add');
    expect(next.candidates).toEqual([{ projectId: 'p1', relativePath: 'src/x.ts', reasons: ['pathAffinity'], excluded: false, score: 0 }]);
  });

  it('keeps state unchanged in add mode with no files', () => {
    const state = stateWith({ candidates: [candidate('a.ts')], selectedKeys: ['p1:a.ts'] });
    const next = applyFileSelection(state, [], 'add');
    expect(next.selectedKeys).toEqual(['p1:a.ts']);
    expect(next.candidates).toEqual(state.candidates);
  });
});

describe('keyToFileRef', () => {
  it('splits on the first colon only', () => {
    expect(keyToFileRef('p1:src/a:b.ts')).toEqual({ projectId: 'p1', relativePath: 'src/a:b.ts' });
  });

  it.each(['', ':a.ts', 'p1:', 'nocolon'])('rejects %j', key => {
    expect(keyToFileRef(key)).toBeUndefined();
  });
});
