import { describe, expect, it } from 'vitest';
import {
  SELECTION_SETS_KEY, loadSelectionSets, normalizeSetName, persistSelectionSets, removeSelectionSet, upsertSelectionSet,
} from './selectionSets';

const memoryStorage = (initial?: string) => {
  const data = new Map<string, string>(initial === undefined ? [] : [[SELECTION_SETS_KEY, initial]]);
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
};

const now = new Date('2026-12-21T10:00:00Z');

describe('selection sets', () => {
  it('round-trips sets through storage', () => {
    const storage = memoryStorage();
    const sets = upsertSelectionSet([], 'auth', ['p1:a.ts', 'p1:a.ts', 'p1:b.ts'], now);
    persistSelectionSets(sets, storage);
    expect(loadSelectionSets(storage)).toEqual([{ name: 'auth', keys: ['p1:a.ts', 'p1:b.ts'], savedAt: '2026-12-21T10:00:00.000Z' }]);
  });

  it('replaces a set with the same name and keeps sets sorted', () => {
    const sets = upsertSelectionSet(upsertSelectionSet([], 'zeta', ['p1:z.ts'], now), 'alpha', ['p1:a.ts'], now);
    const updated = upsertSelectionSet(sets, 'zeta', ['p1:new.ts'], now);
    expect(updated.map(set => set.name)).toEqual(['alpha', 'zeta']);
    expect(updated[1].keys).toEqual(['p1:new.ts']);
  });

  it('removes a set by name', () => {
    const sets = upsertSelectionSet([], 'auth', ['p1:a.ts'], now);
    expect(removeSelectionSet(sets, 'auth')).toEqual([]);
    expect(removeSelectionSet(sets, 'missing')).toEqual(sets);
  });

  it.each(['not json', '{"a":1}', '[{"name":1}]', '[{"name":"x","keys":[1],"savedAt":"t"}]'])(
    'ignores malformed storage %s',
    raw => expect(loadSelectionSets(memoryStorage(raw))).toEqual([]),
  );

  it('reports a failed save instead of throwing', () => {
    const failing = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
    expect(persistSelectionSets([], failing)).toBe(false);
    expect(persistSelectionSets([], memoryStorage())).toBe(true);
  });

  it('returns an empty list when nothing is stored', () => {
    expect(loadSelectionSets(memoryStorage())).toEqual([]);
  });

  it('normalizes set names', () => {
    expect(normalizeSetName('  auth  ')).toBe('auth');
    expect(normalizeSetName('   ')).toBeUndefined();
    expect(normalizeSetName('x'.repeat(200))).toHaveLength(80);
  });
});
