// src/features/repository-context/__tests__/ScannerExclusionParity.test.ts
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listProjectFiles } from '../infrastructure/filesystem/ProjectFileTree';
import { ProjectScannerClient } from '../infrastructure/filesystem/ProjectScannerClient';
import type { Project } from '../domain/Project';

describe('Scanner & Tree Exclusion Parity', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'codeprep-parity-'));
    await createTestFixture(tempDir);
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  it('produces identical included file lists across ProjectFileTree and ProjectScannerClient', async () => {
    const treeFiles = await listProjectFiles(tempDir, true);
    const scanner = new ProjectScannerClient();
    const project: Project = { id: 'parity-test', name: 'Parity Test', rootPath: tempDir };
    const scanned = await scanner.scanProjectFiles(project);
    const scannerFiles = scanned.map((f) => f.relativePath).sort((a, b) => a.localeCompare(b));

    const expected = [
      '.env.example',
      '.env.sample',
      '.env.template',
      '.gitignore',
      'docs/readme.md',
      'src/index.ts',
    ];

    expect(treeFiles).toEqual(expected);
    expect(scannerFiles).toEqual(expected);
    expect(treeFiles).toEqual(scannerFiles);
  });
});

async function createTestFixture(dir: string): Promise<void> {
  await populateAllowedFiles(dir);
  await populateExcludedFiles(dir);
}

async function populateAllowedFiles(dir: string): Promise<void> {
  await mkdir(join(dir, 'src'), { recursive: true });
  await mkdir(join(dir, 'docs'), { recursive: true });
  await writeFile(join(dir, 'src/index.ts'), 'export const a = 1;');
  await writeFile(join(dir, 'docs/readme.md'), '# Docs');
  await writeFile(join(dir, '.env.example'), 'SAMPLE_API_KEY=');
  await writeFile(join(dir, '.env.sample'), 'SAMPLE=1');
  await writeFile(join(dir, '.env.template'), 'TEMPLATE=1');
}

async function populateExcludedFiles(dir: string): Promise<void> {
  await mkdir(join(dir, '.venv/bin'), { recursive: true });
  await mkdir(join(dir, 'node_modules/pkg'), { recursive: true });
  await mkdir(join(dir, 'dist'), { recursive: true });
  await mkdir(join(dir, 'custom-cache'), { recursive: true });
  await writeFile(join(dir, '.venv/bin/activate'), '#!/bin/sh');
  await writeFile(join(dir, 'node_modules/pkg/index.js'), '{}');
  await writeFile(join(dir, 'dist/bundle.js'), 'bundle');
  await writeFile(join(dir, '.env'), 'SECRET_KEY=123');
  await writeFile(join(dir, '.env.local'), 'SECRET_KEY=123');
  await writeFile(join(dir, 'server.key'), 'PRIVATE_KEY');
  await writeFile(join(dir, 'custom-cache/cached.json'), '{}');
  await writeFile(join(dir, 'debug.log'), 'error log');
  await writeFile(join(dir, '.gitignore'), 'custom-cache/\n*.log\n');
}

