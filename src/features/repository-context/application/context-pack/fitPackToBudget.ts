import { evaluateBudget, type ContextBudget } from '../../domain/context-pack/ContextBudget';
import type { ContextEntry } from '../../domain/context-pack/ContextEntry';
import type { ContextFormatterPort } from '../ports';

export type PackRenderInput = Readonly<{
  /** In priority order, entry points (role `target`) first. */
  entries: readonly ContextEntry[];
  /** Contents by relative path. A file that could not be read has no item. */
  contents: ReadonlyMap<string, string>;
  limit: number;
  formatter: ContextFormatterPort;
  renderHeader?: (entries: readonly ContextEntry[]) => string;
}>;

export type FittedPack = Readonly<{
  entries: readonly ContextEntry[];
  omittedEntries: readonly ContextEntry[];
  content: string;
  budget: ContextBudget;
}>;

/**
 * Leaves out whole files from the lowest priority until the rendered pack is within the limit.
 * Entry points are never left out; if the pack is still too large, it says so.
 */
export const fitPackToBudget = (input: PackRenderInput): FittedPack => {
  let kept = input.entries.length;
  let pack = renderPack(input, kept, false);
  while (!pack.budget.withinLimit && isOmittable(input.entries[kept - 1])) {
    kept -= 1;
    pack = renderPack(input, kept, false);
  }
  return pack.budget.withinLimit ? pack : renderPack(input, kept, true);
};

const isOmittable = (entry: ContextEntry | undefined): boolean =>
  entry !== undefined && entry.role !== 'target';

const renderPack = (input: PackRenderInput, kept: number, exceeded: boolean): FittedPack => {
  const entries = input.entries.slice(0, kept);
  const omittedEntries = input.entries.slice(kept);
  const content = [
    input.renderHeader?.(entries) ?? '',
    input.formatter.format({ format: 'markdown', files: toFiles(entries, input.contents) }),
    omittedNotice(omittedEntries, input.limit),
    exceeded ? exceededNotice(input.limit) : '',
  ].join('');
  const budget = evaluateBudget(new TextEncoder().encode(content).byteLength, input.limit);
  return { entries, omittedEntries, content, budget };
};

const toFiles = (entries: readonly ContextEntry[], contents: ReadonlyMap<string, string>) =>
  entries.flatMap(({ relativePath }) => {
    const content = contents.get(relativePath);
    return content === undefined ? [] : [{ relativePath, content }];
  });

const omittedNotice = (omitted: readonly ContextEntry[], limit: number): string => {
  if (omitted.length === 0) return '';
  const list = omitted.map((e) => `- \`${e.relativePath}\` (${e.role})`).join('\n');
  return `\n## Omitted Files (token limit)\n\nLeft out to fit the limit of ${limit} estimated tokens:\n${list}\n`;
};

const exceededNotice = (limit: number): string =>
  `\n## Token Limit Exceeded\n\nThis pack is larger than the limit of ${limit} estimated tokens even with every file other than the entry points left out. Entry points are never cut or left out.\n`;
