import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findMissingPaths, loadGoldenSet, parseGoldenSet } from '../goldenSet';

const root = resolve(__dirname, '../../..');

describe('golden set', () => {
  it('references only existing files', () => {
    const missing = findMissingPaths(root, loadGoldenSet(root)).map((m) => `${m.id}: ${m.path}`);
    expect(missing).toEqual([]);
  });

  it('reports the task id and path of broken references, including case mismatches', () => {
    const tasks = [{ id: 'X-1', task: 't', expectedEntryPoints: ['package.json', 'Package.json', 'no/such.ts', 'scripts'] }];
    expect(findMissingPaths(root, tasks)).toEqual([
      { id: 'X-1', path: 'Package.json' },
      { id: 'X-1', path: 'no/such.ts' },
      { id: 'X-1', path: 'scripts' },
    ]);
  });

  it.each(['[]', '{}', '[{"id":"X-1","task":"t","expectedEntryPoints":[]}]', '[null]'])(
    'rejects malformed data: %s',
    (json) => {
      expect(() => parseGoldenSet(json)).toThrow();
    }
  );
});
