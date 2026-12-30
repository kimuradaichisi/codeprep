/** BM25 over words: rare words and words that occur often in a file count for more. */
const K1 = 1.2;
const B = 0.75;

const LATIN = /[A-Za-z]+|\d+/g;
const JAPANESE = /[\u3040-\u30ff\u4e00-\u9fff]+/g;

/** Identifiers are split into their words; Japanese, which has no spaces, into pairs of characters. */
export const tokenizeForSearch = (text: string): readonly string[] => {
  const split = text.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  const words = (split.match(LATIN) ?? []).map((word) => word.toLowerCase());
  for (const run of split.match(JAPANESE) ?? []) {
    if (run.length < 2) words.push(run);
    for (let i = 0; i + 1 < run.length; i++) words.push(run.slice(i, i + 2));
  }
  return words;
};

export type SearchDocument = Readonly<{
  key: string;
  length: number;
  /** How often each word of the query occurs. */
  counts: ReadonlyMap<string, number>;
}>;

export const toSearchDocument = (key: string, text: string, query: ReadonlySet<string>): SearchDocument => {
  const words = tokenizeForSearch(text);
  const counts = new Map<string, number>();
  for (const word of words) if (query.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
  return { key, length: words.length, counts };
};

type Corpus = Readonly<{ size: number; averageLength: number; frequency: ReadonlyMap<string, number> }>;

const describeCorpus = (documents: readonly SearchDocument[]): Corpus => {
  const frequency = new Map<string, number>();
  for (const { counts } of documents) for (const word of counts.keys()) frequency.set(word, (frequency.get(word) ?? 0) + 1);
  const total = documents.reduce((sum, document) => sum + document.length, 0);
  return { size: documents.length, averageLength: total / Math.max(1, documents.length) || 1, frequency };
};

const scoreDocument = ({ counts, length }: SearchDocument, corpus: Corpus): number => {
  let score = 0;
  for (const [word, count] of counts) {
    const found = corpus.frequency.get(word) ?? 0;
    const rarity = Math.log(1 + (corpus.size - found + 0.5) / (found + 0.5));
    score += (rarity * count * (K1 + 1)) / (count + K1 * (1 - B + (B * length) / corpus.averageLength));
  }
  return score;
};

/** Keys of the documents that hold a word of the query, best first. */
export const rankByBm25 = (documents: readonly SearchDocument[]): readonly string[] => {
  const corpus = describeCorpus(documents);
  return documents
    .map((document) => ({ key: document.key, score: scoreDocument(document, corpus) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : 1))
    .map((entry) => entry.key);
};
