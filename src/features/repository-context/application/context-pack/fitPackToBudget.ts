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
  const order = keepOrder(input.entries);
  let kept = order.length;
  let pack = renderPack(input, order.slice(0, kept), false);
  while (!pack.budget.withinLimit && isOmittable(order[kept - 1])) {
    kept -= 1;
    pack = renderPack(input, order.slice(0, kept), false);
  }
  return pack.budget.withinLimit ? pack : renderPack(input, order.slice(0, kept), true);
};

/** The order to keep files in: entry points, then their dependencies, then the rest as given. */
const keepOrder = (entries: readonly ContextEntry[]): readonly ContextEntry[] =>
  [...entries].sort((a, b) => keepRank(a) - keepRank(b));

const keepRank = (entry: ContextEntry): number => {
  if (entry.role === 'target') return 0;
  return entry.role === 'dependency' ? 1 : 2;
};

const isOmittable = (entry: ContextEntry | undefined): boolean =>
  entry !== undefined && entry.role !== 'target';

/** Both lists keep the order of `input.entries`. */
const renderPack = (input: PackRenderInput, keep: readonly ContextEntry[], exceeded: boolean): FittedPack => {
  const keepSet = new Set(keep);
  const entries = input.entries.filter((e) => keepSet.has(e));
  const omittedEntries = input.entries.filter((e) => !keepSet.has(e));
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
