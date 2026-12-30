import { describe, expect, it } from 'vitest';
import { extractTaskSearchTerms } from '../discovery/TaskSearchTermExtractor';

describe('words that carry no meaning', () => {
  it('are not searched for', () => {
    expect(extractTaskSearchTerms('Show only the errors in all of it, not as JSON'))
      .toEqual(['Show', 'errors', 'JSON']);
  });

  it('keep short words that do carry one', () => {
    expect(extractTaskSearchTerms('ui db ci')).toEqual(['ui', 'db', 'ci']);
  });

  it('are kept when quoted or part of a path', () => {
    expect(extractTaskSearchTerms('rename "all" in src/on/list.ts')).toEqual(expect.arrayContaining(['all', 'on']));
  });
});
