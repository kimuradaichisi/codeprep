import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RipgrepClient } from '../../../infrastructure/search/RipgrepClient';
import { TextCandidateSource } from '../TextCandidateSource';

let root = '';
const discover = (term: string) =>
  new TextCandidateSource(new RipgrepClient()).discover({ id: 'p', name: 'P', rootPath: root }, [term]);

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'codeprep-literal-'));
});
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

describe('TextCandidateSource with regular expression characters in a term', () => {
  it.each(['/posts/:id{[0-9]+', 'run(a|b', 'list[0]', 'a.b?c*d', 'C:\\temp', '^end$'])(
    'finds %s as written',
    async (term) => {
      await writeFile(join(root, 'hit.ts'), `// ${term}\n`);

      const found = await discover(term);

      expect(found.map((evidence) => [evidence.relativePath, evidence.matchedTerm])).toEqual([['hit.ts', term]]);
    },
  );

  it('does not read a dot as any character', async () => {
    await writeFile(join(root, 'other.ts'), 'orderXts\n');

    await expect(discover('order.ts')).resolves.toEqual([]);
  });
});
