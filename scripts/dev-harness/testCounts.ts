import { stripVTControlCharacters } from 'node:util';
import type { TestCounts } from './types';

/** A line of vitest's closing summary, such as `Tests  1 failed | 7 passed | 2 skipped (10)`. */
function summaryLine(lines: readonly string[], label: string): string | undefined {
  const line = new RegExp(`^\\s*${label}\\s{2,}.*\\(\\d+\\)\\s*$`);
  return lines.filter((candidate) => line.test(candidate)).at(-1);
}

// vitest leaves out a standing that no test has, so its absence is a real zero.
const countOf = (line: string, standing: string): number =>
  Number(new RegExp(`(\\d+) ${standing}\\b`).exec(line)?.[1] ?? 0);

/** The counts of the last test run in the output, or null when it has no summary: unknown, not zero. */
export function readTestCounts(output: string): TestCounts | null {
  const lines = stripVTControlCharacters(output).split(/\r?\n/);
  const files = summaryLine(lines, 'Test Files');
  const tests = summaryLine(lines, 'Tests');
  if (!files || !tests) return null;
  return {
    files: Number(/\((\d+)\)\s*$/.exec(files)![1]),
    passed: countOf(tests, 'passed'),
    failed: countOf(tests, 'failed'),
    skipped: countOf(tests, 'skipped'),
  };
}
