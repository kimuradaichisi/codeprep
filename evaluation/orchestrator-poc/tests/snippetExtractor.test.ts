// evaluation/orchestrator-poc/tests/snippetExtractor.test.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect } from 'vitest';
import { extractSymbolSnippet } from '../src/snippetExtractor';

describe('snippetExtractor', () => {
  const sampleCode = `
import { something } from './other';

// Some comment
export function helper() {
  return 1;
}

/**
 * Main export function
 */
export async function readConfig(cwd: string) {
  const config = await load(cwd);
  if (!config) {
    throw new Error('Config missing');
  }
  return config;
}

export function otherFunc() {
  return 2;
}
`.trim();

  it('extracts snippet around symbol definition with exact startLine and endLine', () => {
    const res = extractSymbolSnippet(sampleCode, 'readConfig', 10);
    expect(res.isExcerpt).toBe(true);
    expect(res.snippet).toContain('export async function readConfig');
    expect(res.startLine).toBeGreaterThan(1);
    expect(res.endLine).toBeGreaterThanOrEqual(res.startLine);
    expect(res.snippetLines).toBe(res.endLine - res.startLine + 1);
  });

  it('falls back to file beginning when symbol is not found', () => {
    const res = extractSymbolSnippet(sampleCode, 'nonExistentSymbol', 5);
    expect(res.startLine).toBe(1);
    expect(res.endLine).toBe(5);
    expect(res.snippetLines).toBe(5);
    expect(res.snippet).toContain('import { something }');
  });

  it('handles short file without excerpt flag', () => {
    const shortCode = 'export const a = 1;\nexport const b = 2;';
    const res = extractSymbolSnippet(shortCode, 'a', 10);
    expect(res.isExcerpt).toBe(false);
    expect(res.snippetLines).toBe(2);
    expect(res.startLine).toBe(1);
    expect(res.endLine).toBe(2);
  });
});
