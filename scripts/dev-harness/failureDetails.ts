import { stripVTControlCharacters } from 'node:util';

/** Turns the output of a failed gate into the text worth reading. */
export type FailureOutput = Readonly<{ stdout: string; stderr: string }>;

const HEAD_LIMIT = 2000;
const TAIL_LIMIT = 2000;
const REASON_LINES = 3;
const LISTED_FAILURES = 20;

/** A heading of the failure list of vitest, such as ` FAIL  path > suite > test`. */
const FAIL_LINE = /^\s*FAIL\s+\S/;

const head = (text: string): string =>
  text.length <= HEAD_LIMIT ? text : `${text.slice(0, HEAD_LIMIT)}\n... (${text.length - HEAD_LIMIT} characters omitted)`;

const tail = (text: string): string =>
  text.length <= TAIL_LIMIT ? text : `(${text.length - TAIL_LIMIT} characters omitted) ...\n${text.slice(-TAIL_LIMIT)}`;

const present = (parts: readonly string[]): string => parts.filter((part) => part.trim().length > 0).join('\n');

/** For checks that print their errors first, such as lint and the type check. */
export const leadingDetails = ({ stdout, stderr }: FailureOutput): string => present([head(stderr), head(stdout)]);

/** The first paragraph under a heading, without the source excerpt that follows it. */
function reasonAfter(lines: readonly string[], index: number): readonly string[] {
  const rest = lines.slice(index + 1, index + 1 + REASON_LINES);
  const end = rest.findIndex((line) => line.trim() === '' || /^\s*(?:❯|FAIL\s)/.test(line));
  return (end < 0 ? rest : rest.slice(0, end)).map((line) => `    ${line.trim()}`);
}

function listFailures(lines: readonly string[]): string {
  const failures = lines.flatMap((line, index) =>
    FAIL_LINE.test(line) ? [{ name: line.trim(), reason: reasonAfter(lines, index) }] : []
  );
  const detailed = failures.slice(0, LISTED_FAILURES).flatMap(({ name, reason }) => [name, ...reason]);
  const others = failures.slice(LISTED_FAILURES).map(({ name }) => name);
  const note = others.length > 0 ? [`(reasons of ${others.length} more failures omitted)`, ...others] : [];
  return [...detailed, ...note, '(the rest of the output is omitted)'].join('\n');
}

/** For test runs, whose failures come after the progress log, possibly on either stream. */
export function testDetails({ stdout, stderr }: FailureOutput): string {
  const lines = stripVTControlCharacters(`${stdout}\n${stderr}`).split(/\r?\n/);
  if (lines.some((line) => FAIL_LINE.test(line))) return listFailures(lines);
  return present([tail(stdout), tail(stderr)]);
}
