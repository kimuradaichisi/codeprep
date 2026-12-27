import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const GOLDEN_SET_PATH = 'tests/evaluation/semantic-entry-point-golden.json';

export type GoldenTask = Readonly<{
  id: string;
  task: string;
  expectedEntryPoints: readonly string[];
}>;

export type MissingPath = Readonly<{ id: string; path: string }>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

const isTextList = (value: unknown): boolean =>
  Array.isArray(value) && value.length > 0 && value.every(isText);

const isGoldenTask = (value: unknown): value is GoldenTask => {
  if (!isRecord(value)) return false;
  return isText(value.id) && isText(value.task) && isTextList(value.expectedEntryPoints);
};

export function parseGoldenSet(json: string): readonly GoldenTask[] {
  const data: unknown = JSON.parse(json);
  if (!Array.isArray(data) || data.length === 0) throw new Error('正解データが空か、配列ではありません');
  return data.map((item: unknown, index) => {
    if (!isGoldenTask(item)) throw new Error(`正解データの ${index + 1} 件目の形式が不正です`);
    return item;
  });
}

export function loadGoldenSet(root: string): readonly GoldenTask[] {
  return parseGoldenSet(readFileSync(join(root, GOLDEN_SET_PATH), 'utf8'));
}

// 順位の照合は大文字小文字を区別するため、Windows でも表記の一致まで確認する。
function isExistingFile(root: string, relativePath: string): boolean {
  let current = root;
  for (const segment of relativePath.split('/')) {
    if (!statSync(current).isDirectory() || !readdirSync(current).includes(segment)) return false;
    current = join(current, segment);
  }
  return statSync(current).isFile();
}

export function findMissingPaths(root: string, tasks: readonly GoldenTask[]): readonly MissingPath[] {
  return tasks.flatMap((task) =>
    task.expectedEntryPoints
      .filter((path) => !isExistingFile(root, path))
      .map((path) => ({ id: task.id, path }))
  );
}
