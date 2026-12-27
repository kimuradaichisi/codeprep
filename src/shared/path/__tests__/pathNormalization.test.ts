/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect } from 'vitest';
import {
  toPosixPath,
  toRepositoryRelativePosixPath,
  isTemporaryOrEditorFile,
} from '../pathNormalization';

describe('pathNormalization', () => {
  it('converts backslashes to forward slashes', () => {
    expect(toPosixPath('src\\lib\\util.ts')).toBe('src/lib/util.ts');
    expect(toPosixPath('C:\\project\\src\\index.ts')).toBe('C:/project/src/index.ts');
  });

  it('normalizes relative path within workspace', () => {
    const isWindows = process.platform === 'win32';
    const ws = isWindows ? 'C:/repo' : '/repo';
    const absolutePath = isWindows ? 'C:\\repo\\src\\app.ts' : '/repo/src/app.ts';
    expect(toRepositoryRelativePosixPath(absolutePath, ws)).toBe('src/app.ts');
    expect(toRepositoryRelativePosixPath('src\\app.ts', ws)).toBe('src/app.ts');
    expect(toRepositoryRelativePosixPath('./src/app.ts', ws)).toBe('src/app.ts');
    expect(toRepositoryRelativePosixPath('/src/app.ts', ws)).toBe('src/app.ts');
  });

  it('identifies temporary and editor backup files', () => {
    expect(isTemporaryOrEditorFile('src/lib/.DS_Store')).toBe(true);
    expect(isTemporaryOrEditorFile('Thumbs.db')).toBe(true);
    expect(isTemporaryOrEditorFile('src/.~temp.ts')).toBe(true);
    expect(isTemporaryOrEditorFile('~$doc.docx')).toBe(true);
    expect(isTemporaryOrEditorFile('src/file.ts.swp')).toBe(true);
    expect(isTemporaryOrEditorFile('src/file.ts.swo')).toBe(true);
    expect(isTemporaryOrEditorFile('src/file.ts')).toBe(false);
    expect(isTemporaryOrEditorFile('src/swp/normal.ts')).toBe(false);
  });
});
