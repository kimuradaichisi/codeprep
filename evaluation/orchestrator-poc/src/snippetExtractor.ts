// evaluation/orchestrator-poc/src/snippetExtractor.ts
/*
 * Copyright 2026 CodePrep Contributors
 */

export interface SnippetResult {
  readonly snippet: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly snippetLines: number;
  readonly isExcerpt: boolean;
}

export function extractSymbolSnippet(
  fullText: string,
  symbolName: string,
  maxLines = 40
): SnippetResult {
  const lines = fullText.split(/\r?\n/);
  if (lines.length === 0) {
    return { snippet: '', startLine: 1, endLine: 1, snippetLines: 0, isExcerpt: false };
  }

  const targetLineIdx = findBestSymbolLine(lines, symbolName);
  if (targetLineIdx === -1) {
    // シンボルが見つからない場合は先頭から maxLines 行を抜粋
    const end = Math.min(lines.length, maxLines);
    const slice = lines.slice(0, end);
    return {
      snippet: slice.join('\n'),
      startLine: 1,
      endLine: end,
      snippetLines: slice.length,
      isExcerpt: end < lines.length,
    };
  }

  // シンボル発見行の前後を抜粋（前8行、後32行など）
  const halfWindow = Math.floor(maxLines / 2);
  const startIdx = Math.max(0, targetLineIdx - 8);
  const endIdx = Math.min(lines.length, startIdx + maxLines);
  const finalStartIdx = Math.max(0, Math.min(startIdx, lines.length - maxLines));
  const slice = lines.slice(finalStartIdx, endIdx);

  return {
    snippet: slice.join('\n'),
    startLine: finalStartIdx + 1,
    endLine: endIdx,
    snippetLines: slice.length,
    isExcerpt: slice.length < lines.length,
  };
}

function findBestSymbolLine(lines: readonly string[], symbolName: string): number {
  if (!symbolName) return -1;
  const regex = new RegExp(`\\b${escapeRegExp(symbolName)}\\b`);

  // 1. 定義やエクスポート行を優先探索
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (regex.test(line) && (line.includes('export') || line.includes('function') || line.includes('const') || line.includes('class'))) {
      return i;
    }
  }

  // 2. インポート行や使用行
  for (let i = 0; i < lines.length; i++) {
    if (regex.test(lines[i])) {
      return i;
    }
  }

  return -1;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
