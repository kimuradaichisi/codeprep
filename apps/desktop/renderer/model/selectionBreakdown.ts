import type { AnalyzedCandidate } from '../../../../src/features/repository-context/application/ports';
import { candidateKey } from './tokenBudget';

export type BreakdownRow = Readonly<{ label: string; files: number; tokens: number }>;

export type SelectionBreakdown = Readonly<{
  files: number;
  tokens: number;
  unknownSize: number;
  byExtension: readonly BreakdownRow[];
  byFolder: readonly BreakdownRow[];
}>;

export const ROOT_LABEL = '(root)';
export const NO_EXTENSION_LABEL = '(none)';
export const MAX_BREAKDOWN_ROWS = 8;

const tokensOf = (file: AnalyzedCandidate): number => Math.ceil((file.size ?? 0) / 4);

const extensionOf = (path: string): string => {
  const base = path.split('/').at(-1) ?? path;
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot).toLowerCase() : NO_EXTENSION_LABEL;
};

const folderOf = (path: string): string => {
  const slash = path.indexOf('/');
  return slash > 0 ? `${path.slice(0, slash)}/` : ROOT_LABEL;
};

const addTo = (rows: Map<string, { files: number; tokens: number }>, label: string, tokens: number): void => {
  const row = rows.get(label) ?? { files: 0, tokens: 0 };
  rows.set(label, { files: row.files + 1, tokens: row.tokens + tokens });
};

const toRows = (rows: ReadonlyMap<string, { files: number; tokens: number }>): readonly BreakdownRow[] => {
  const sorted = [...rows].map(([label, row]) => ({ label, ...row }))
    .sort((a, b) => b.tokens - a.tokens || b.files - a.files || a.label.localeCompare(b.label));
  if (sorted.length <= MAX_BREAKDOWN_ROWS) return sorted;
  const rest = sorted.slice(MAX_BREAKDOWN_ROWS - 1);
  const other = { label: `(${rest.length} others)`, files: sum(rest, 'files'), tokens: sum(rest, 'tokens') };
  return [...sorted.slice(0, MAX_BREAKDOWN_ROWS - 1), other];
};

const sum = (rows: readonly BreakdownRow[], field: 'files' | 'tokens'): number =>
  rows.reduce((total, row) => total + row[field], 0);

export const summarizeSelection = (
  files: readonly AnalyzedCandidate[],
  selectedKeys: readonly string[],
): SelectionBreakdown => {
  const selected = new Set(selectedKeys);
  const chosen = files.filter(file => selected.has(candidateKey(file.projectId, file.relativePath)));
  const byExtension = new Map<string, { files: number; tokens: number }>();
  const byFolder = new Map<string, { files: number; tokens: number }>();
  for (const file of chosen) {
    const path = file.relativePath.replace(/\\/g, '/');
    addTo(byExtension, extensionOf(path), tokensOf(file));
    addTo(byFolder, folderOf(path), tokensOf(file));
  }
  return {
    files: chosen.length,
    tokens: chosen.reduce((total, file) => total + tokensOf(file), 0),
    unknownSize: chosen.filter(file => file.size === undefined).length,
    byExtension: toRows(byExtension),
    byFolder: toRows(byFolder),
  };
};
