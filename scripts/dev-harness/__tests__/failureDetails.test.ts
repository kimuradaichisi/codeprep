import { describe, expect, it } from 'vitest';
import { leadingDetails, testDetails } from '../failureDetails';

const progress = Array.from({ length: 200 }, (_, i) => `[cli] progress ${i}`).join('\n');
const failure = (name: string, reason: string) => ` FAIL  apps/cli/x.test.ts > ${name}\n${reason}\n ❯ apps/cli/x.test.ts:3:1\n`;

describe('details of a failed test run', () => {
  it('names failures that come after a long progress log', () => {
    const stderr = `${progress}\n${failure('one', 'AssertionError: expected 1 to be 2')}${failure('two', 'Error: boom')}`;

    const details = testDetails({ stdout: '', stderr });

    expect(details).toContain('> one\n    AssertionError: expected 1 to be 2');
    expect(details).toContain('> two\n    Error: boom');
    expect(details).toContain('omitted');
    expect(details).not.toContain('progress 0');
  });

  it('reads failures on stdout although stderr has a log', () => {
    const details = testDetails({ stdout: failure('one', '\u001b[31mError: boom\u001b[0m'), stderr: progress });

    expect(details).toContain('> one\n    Error: boom');
  });

  it('keeps every name and counts the reasons left out', () => {
    const stderr = Array.from({ length: 25 }, (_, i) => failure(`case ${i}`, `Error: ${i}`)).join('\n');

    const details = testDetails({ stdout: '', stderr });

    expect(details).toContain('reasons of 5 more failures omitted');
    expect(details).toContain('> case 24');
    expect(details).not.toContain('Error: 24');
  });

  it('keeps the end of both streams when there is no failure list', () => {
    const details = testDetails({ stdout: `${progress}\nlast of stdout`, stderr: 'crashed' });

    expect(details).toContain('last of stdout');
    expect(details).toContain('crashed');
    expect(details).toContain('characters omitted');
  });
});

describe('details of a static check', () => {
  it('keeps the start of each stream and says what was left out', () => {
    const details = leadingDetails({ stdout: `first error\n${'x'.repeat(5000)}`, stderr: 'npm notice' });

    expect(details).toContain('npm notice');
    expect(details).toContain('first error');
    expect(details).toContain('characters omitted');
  });
});
