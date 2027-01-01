import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findConflictMarkers, markerLines } from '../check-conflict-markers';

// Built from parts, so that the check does not find its own test.
const OURS = `${'<'.repeat(7)} HEAD`;
const THEIRS = `${'>'.repeat(7)} branch`;
const SEPARATOR = '='.repeat(7);

describe('conflict markers', () => {
  let root = '';
  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    root = '';
  });

  it('names the lines that start with a marker', () => {
    expect(markerLines(['a', OURS, 'b', SEPARATOR, 'c', THEIRS].join('\r\n'))).toEqual([2, 6]);
  });

  it('leaves heading underlines and markers inside a line alone', () => {
    expect(markerLines(['Title', SEPARATOR, `text ${OURS}`, '<'.repeat(7), '<'.repeat(8)].join('\n'))).toEqual([]);
  });

  it('looks at tracked text files only, and reports the file and line', async () => {
    root = await mkdtemp(join(tmpdir(), 'codeprep-markers-'));
    execFileSync('git', ['init', '-q'], { cwd: root });
    await writeFile(join(root, '変更 log.md'), `ok\n${OURS}\n`);
    await writeFile(join(root, 'image.bin'), `\0\n${OURS}\n`);
    await writeFile(join(root, 'gone.md'), `${OURS}\n`);
    execFileSync('git', ['add', '-A'], { cwd: root });
    await rm(join(root, 'gone.md'));
    await writeFile(join(root, 'untracked.md'), `${OURS}\n`);

    expect(findConflictMarkers(root)).toEqual(['変更 log.md:2']);
  });
});
