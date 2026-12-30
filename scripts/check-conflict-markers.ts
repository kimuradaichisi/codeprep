import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';

// A line of "=" alone is a heading underline in documents, so it is not looked for.
const MARKER = /^(?:<{7}|>{7}) /;

/** The numbers of the lines that start with a conflict marker. */
export const markerLines = (content: string): readonly number[] =>
  content.split('\n').flatMap((line, index) => (MARKER.test(line) ? [index + 1] : []));

const trackedFiles = (root: string): readonly string[] => {
  const output = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return [...new Set(output.split('\0').filter(Boolean))];
};

/** Empty for a deleted file, a submodule folder and a binary file. */
const readText = (file: string): string => {
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return '';
  const content = fs.readFileSync(file, 'utf8');
  return content.includes('\0') ? '' : content;
};

/** "file:line" for every conflict marker in the files git tracks. */
export const findConflictMarkers = (root: string): readonly string[] =>
  trackedFiles(root).flatMap(file => markerLines(readText(path.join(root, file))).map(line => `${file}:${line}`));

export function reportConflictMarkers(root = process.cwd()): number {
  const found = findConflictMarkers(root);
  for (const place of found) console.error(`❌ [Conflict Marker] ${place}`);
  return found.length;
}

if (require.main === module && reportConflictMarkers() > 0) process.exitCode = 1;
