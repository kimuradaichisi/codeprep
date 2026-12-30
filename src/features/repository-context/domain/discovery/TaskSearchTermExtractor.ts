// src/features/repository-context/domain/TaskSearchTermExtractor.ts

const QUOTE_REGEX = /["'「『【](.+?)["'」』】]/g;
const PATH_LIKE_REGEX = /[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)+|[a-zA-Z0-9_.-]+\.[a-zA-Z0-9]+/g;
const CODE_IDENTIFIER_REGEX = /[a-zA-Z_][a-zA-Z0-9_.-]*/g;
const CJK_WORD_REGEX = /[\u4E00-\u9FFF\u30A0-\u30FFa-zA-Z0-9_]+/g;

const extractQuotes = (text: string): readonly string[] => {
  const matches: string[] = [];
  let m: RegExpExecArray | null = null;
  while ((m = QUOTE_REGEX.exec(text)) !== null) {
    if (m[1]?.trim()) matches.push(m[1].trim());
  }
  return matches;
};

const extractRegexMatches = (text: string, regex: RegExp): readonly string[] => {
  const found = text.match(regex);
  return found ? found.map((t) => t.trim()) : [];
};

/** English words that match almost every file. Short words with a meaning (ui, db, ci) are not here. */
export const STOP_WORDS: ReadonlySet<string> = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'in', 'into', 'is', 'it', 'of', 'on', 'or', 'so',
  'that', 'the', 'this', 'to', 'via', 'when', 'with', 'about', 'not', 'no', 'if', 'its', 'than', 'then', 'but',
  'can', 'do', 'does', 'only', 'instead', 'all',
]);

const isValidTerm = (term: string, asWritten: ReadonlySet<string>): boolean => {
  if (!term || term.length < 2) return false;
  const lower = term.toLowerCase();
  if (STOP_WORDS.has(lower) && !asWritten.has(lower)) return false;
  // ひらがなのみで構成された短い助詞や接続語は除外
  if (/^[\u3040-\u309F]+$/.test(term) && term.length <= 2) return false;
  return true;
};

const deduplicateAndFilter = (terms: readonly string[], asWritten: ReadonlySet<string>): readonly string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const term of terms) {
    const cleaned = term.trim().replace(/^[.,:;!?'"()[\]{}]+|[.,:;!?'"()[\]{}]+$/g, '');
    if (!isValidTerm(cleaned, asWritten) || seen.has(cleaned.toLowerCase())) continue;
    seen.add(cleaned.toLowerCase());
    result.push(cleaned);
  }
  return Object.freeze(result);
};

export const extractTaskSearchTerms = (task: string): readonly string[] => {
  const trimmed = task.trim();
  if (!trimmed) return Object.freeze([]);

  const quotes = extractQuotes(trimmed);
  const pathLikes = extractRegexMatches(trimmed, PATH_LIKE_REGEX);
  const identifiers = extractRegexMatches(trimmed, CODE_IDENTIFIER_REGEX);
  const cjkWords = extractRegexMatches(trimmed, CJK_WORD_REGEX);
  const kanjiChunks = extractRegexMatches(trimmed, /[\u4E00-\u9FFF]{2,}/g);

  const rawTerms = [...quotes, ...pathLikes, ...identifiers, ...cjkWords, ...kanjiChunks];
  // A quoted phrase and the parts of a path are what the caller wrote: they are never dropped as stop words.
  const inPaths = pathLikes.flatMap((path) => extractRegexMatches(path, CODE_IDENTIFIER_REGEX));
  return deduplicateAndFilter(rawTerms, new Set([...quotes, ...inPaths].map((term) => term.toLowerCase())));
};
