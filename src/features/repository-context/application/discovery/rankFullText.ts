import type { Project } from '../../domain/Project';
import { rankByBm25, toSearchDocument, tokenizeForSearch, type SearchDocument } from '../../domain/discovery/Bm25Ranker';
import { isIgnoredCandidate } from '../../domain/discovery/EntryPointCandidateScorer';
import { STOP_WORDS } from '../../domain/discovery/TaskSearchTermExtractor';
import type { FileHeadPort, ProjectFilePort } from '../ports';

/** How much of a file goes into the index, and how much is read to get it (up to 4 bytes a character). */
const MAX_CHARACTERS = 60_000;
const MAX_BYTES = MAX_CHARACTERS * 4;
/** Files read at a time. */
const BATCH_SIZE = 32;
/** How long to work before the caller's event loop gets a turn: a turn costs about 15 ms on Windows. */
const YIELD_AFTER_MS = 50;
const MAX_RESULTS = 300;

export type FullTextPorts = Readonly<{ files: ProjectFilePort; fileHead?: FileHeadPort }>;

export type FullTextHit = Readonly<{ projectId: string; relativePath: string }>;

type Source = Readonly<{ hit: FullTextHit; project: Project }>;

const keyOf = ({ projectId, relativePath }: FullTextHit): string => `${projectId}:${relativePath}`;

// The files come from the same ports as everywhere else, so what is excluded is never read.
const listSources = async (projects: readonly Project[], files: ProjectFilePort): Promise<readonly Source[]> => {
  const perProject = await Promise.all(projects.map(async (project) => {
    const listed = await files.list(project).catch(() => []);
    return listed
      .filter(({ relativePath }) => !isIgnoredCandidate(relativePath))
      .map(({ relativePath }) => ({ project, hit: { projectId: project.id, relativePath } }));
  }));
  return perProject.flat();
};

// A binary file holds no words to search, and a file that cannot be read has none to give:
// both are still found by the words of their path.
const readText = async ({ hit, project }: Source, heads: FileHeadPort): Promise<string> => {
  const bytes = await heads.readHead(project, hit.relativePath, MAX_BYTES).catch(() => undefined);
  if (!bytes || bytes.includes(0)) return '';
  // The limit may cut a character in two: the decoder replaces it instead of failing.
  return new TextDecoder().decode(bytes).slice(0, MAX_CHARACTERS);
};

const readDocument = async (source: Source, heads: FileHeadPort, query: ReadonlySet<string>): Promise<SearchDocument> =>
  toSearchDocument(keyOf(source.hit), `${source.hit.relativePath} ${await readText(source, heads)}`, query);

const readDocuments = async (sources: readonly Source[], heads: FileHeadPort, query: ReadonlySet<string>) => {
  const documents: SearchDocument[] = [];
  let yieldedAt = performance.now();
  for (let start = 0; start < sources.length; start += BATCH_SIZE) {
    const batch = sources.slice(start, start + BATCH_SIZE);
    documents.push(...await Promise.all(batch.map((source) => readDocument(source, heads, query))));
    if (performance.now() - yieldedAt < YIELD_AFTER_MS) continue;
    await new Promise((resolve) => setTimeout(resolve, 0));
    yieldedAt = performance.now();
  }
  return documents;
};

/** Files whose path or text holds the words of the task, best first. Nothing is kept between calls. */
export const rankFullText = async (
  ports: FullTextPorts,
  projects: readonly Project[],
  task: string
): Promise<readonly FullTextHit[]> => {
  const query = new Set(tokenizeForSearch(task).filter((word) => !STOP_WORDS.has(word)));
  if (!ports.fileHead || query.size === 0) return [];
  const sources = await listSources(projects, ports.files);
  const documents = await readDocuments(sources, ports.fileHead, query);
  const hits = new Map(sources.map((source) => [keyOf(source.hit), source.hit]));
  return rankByBm25(documents).slice(0, MAX_RESULTS).flatMap((key) => hits.get(key) ?? []);
};
