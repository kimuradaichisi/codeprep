/*
 * Copyright 2026 CodePrep Contributors
 */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ProcessRunner } from '../../search/RipgrepClient';
import { GitMetadataClient } from '../GitMetadataClient';

const failing: ProcessRunner = { run: async () => ({ stdout: '', stderr: 'fatal', exitCode: 128 }) };
const read = (rootPath: string) => new GitMetadataClient(failing).getMetadata({ id: 'p', name: 'p', rootPath });

describe('GitMetadataClient warning (#86)', () => {
  let root = '';
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'codeprep-nogit-'));
    mkdirSync(join(root, 'src'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('does not warn about a folder that Git does not manage', async () => {
    expect(await read(root)).toEqual({ modifiedPaths: [], recentPaths: [] });
  });

  it.each(['.', 'src'])('warns when a folder under Git cannot be read: %s', async (folder) => {
    writeFileSync(join(root, '.git'), 'gitdir: ./missing\n');
    expect((await read(join(root, folder))).warning?.kind).toBe('gitFailure');
  });

  // Git searches from where a link leads, not from the path it was opened by.
  it('warns when a link leads into a folder under Git', async () => {
    writeFileSync(join(root, '.git'), 'gitdir: ./missing\n');
    const outside = mkdtempSync(join(tmpdir(), 'codeprep-link-'));
    const link = join(outside, 'linked');
    // A junction needs no privilege on Windows; elsewhere the type is ignored.
    symlinkSync(join(root, 'src'), link, 'junction');
    try {
      expect((await read(link)).warning?.kind).toBe('gitFailure');
    } finally {
      rmSync(link, { recursive: true, force: true });
      rmSync(outside, { recursive: true, force: true });
    }
  });
});
