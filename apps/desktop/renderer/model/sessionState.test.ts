import { describe, expect, it } from 'vitest';
import {
  MAX_SAVED_KEYS, MAX_SAVED_REQUEST_LENGTH, SESSION_STATE_KEY, keepExistingKeys, loadSessionSnapshot, parseSessionSnapshot, persistSessionSnapshot,
  type SessionSnapshot,
} from './sessionState';

const snapshot: SessionSnapshot = {
  selectedKeys: ['p1:a.ts'], requestKind: 'bug', requestText: 'why?', partTokenLimit: 8000, includeZipReadme: false, format: 'xml',
};

const memoryStorage = (initial?: string) => {
  const data = new Map<string, string>(initial === undefined ? [] : [[SESSION_STATE_KEY, initial]]);
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); }, data };
};

describe('sessionState', () => {
  it('round-trips a snapshot through storage', () => {
    const storage = memoryStorage();
    expect(persistSessionSnapshot(snapshot, storage)).toBe(true);
    expect(loadSessionSnapshot(storage)).toEqual(snapshot);
  });

  it.each([null, '', 'not json', '42', '"text"', 'null', '[]'])('returns nothing useful for %j', raw => {
    const parsed = parseSessionSnapshot(raw);
    expect(parsed.requestText).toBeUndefined();
    expect(parsed.selectedKeys ?? []).toEqual([]);
  });

  it('drops invalid fields and keeps valid ones', () => {
    const raw = JSON.stringify({ selectedKeys: ['p1:a.ts', 3, null], requestKind: 'nope', requestText: 7, partTokenLimit: 'x', includeZipReadme: 'yes', format: 'pdf' });
    expect(parseSessionSnapshot(raw)).toEqual({ selectedKeys: ['p1:a.ts'] });
  });

  it('limits the number of keys and the request length', () => {
    const many = Array.from({ length: MAX_SAVED_KEYS + 10 }, (_, i) => `p:${i}`);
    const raw = JSON.stringify({ selectedKeys: many, requestText: 'x'.repeat(MAX_SAVED_REQUEST_LENGTH + 5) });
    const parsed = parseSessionSnapshot(raw);
    expect(parsed.selectedKeys).toHaveLength(MAX_SAVED_KEYS);
    expect(parsed.requestText).toHaveLength(MAX_SAVED_REQUEST_LENGTH);
    const storage = memoryStorage();
    persistSessionSnapshot({ ...snapshot, selectedKeys: many, requestText: 'y'.repeat(MAX_SAVED_REQUEST_LENGTH + 5) }, storage);
    const saved = JSON.parse(storage.data.get(SESSION_STATE_KEY) ?? '{}');
    expect(saved.selectedKeys).toHaveLength(MAX_SAVED_KEYS);
    expect(saved.requestText).toHaveLength(MAX_SAVED_REQUEST_LENGTH);
  });

  it('survives unavailable or failing storage', () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    expect(loadSessionSnapshot(broken)).toEqual({});
    expect(persistSessionSnapshot(snapshot, broken)).toBe(false);
  });

  it('keeps only keys of files that still exist', () => {
    expect(keepExistingKeys(['p1:a.ts', 'p1:gone.ts'], new Set(['p1:a.ts']))).toEqual(['p1:a.ts']);
  });
});
