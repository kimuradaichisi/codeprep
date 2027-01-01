/*
 * Copyright 2026 CodePrep Contributors
 */
import { toRepositoryRelativePosixPath } from '../../../../shared/path/pathNormalization';
import type { CanonicalArtifactRole } from '../contract/CanonicalResultModel';
import type { RipgrepMatch } from '../ports';
import { shadows } from './starReexports';
import type { RepositoryAnalysisPorts } from './analysisPorts';
import type { ResolvedTargetDto } from './analysisTypes';
import { isScriptPath, referenceExcerpt, searchName, wholeName } from './namePattern';
import { classifyLineRelation, type RelationClassification, type TargetContext } from './RelationClassifier';
import { classifyArtifactRole } from './RepositoryTargetResolver';

export type Reference = Readonly<{ path: string; role: CanonicalArtifactRole; classification: RelationClassification }>;

type Found = Readonly<{ path: string; match: RipgrepMatch; bindingOnly?: boolean }>;

// A name reached through `export *` can be a common word such as `length`: a file that has only that
// name refers to the target when a statement of it says so.
const isBindingOnly = (alias: string, context: TargetContext): boolean =>
  context.symbolChain?.chain.filter((c) => c.name === alias).every((c) => c.starPath) ?? false;

const BINDINGS: readonly string[] = ['imports', 'reexports'];

// The other names the symbol is re-exported under. `default` is a word of every module, not a name.
const aliasesOf = (name: string, context: TargetContext): readonly string[] =>
  [...new Set(context.symbolChain?.chain.map((c) => c.name) ?? [])].filter((n) => n !== name && n !== 'default');

async function search(ports: RepositoryAnalysisPorts, name: string): Promise<readonly Found[]> {
  const result = await ports.ripgrep!.search(ports.project, searchName(name), 0);
  return result.matches.map((match) => ({ path: toRepositoryRelativePosixPath(match.relativePath, ports.project.rootPath), match }));
}

/** Files that have the name, and TypeScript or JavaScript files that have one of its other names. */
async function findFiles(ports: RepositoryAnalysisPorts, name: string, context: TargetContext): Promise<readonly Found[]> {
  const files = [...await search(ports, name.replace(/\.[^.]+$/, ''))];
  const seen = new Set(files.map((f) => f.path));
  for (const alias of context.targetType === 'symbol' ? aliasesOf(name, context) : []) {
    const added = (await search(ports, alias)).filter((f) => isScriptPath(f.path) && !seen.has(f.path));
    for (const found of added) seen.add(found.path);
    const bindingOnly = isBindingOnly(alias, context);
    files.push(...added.map((found) => ({ ...found, bindingOnly })));
  }
  return files;
}

async function statementsNaming(
  ports: RepositoryAnalysisPorts, found: Found, names: readonly string[], context: TargetContext
): Promise<readonly string[]> {
  const statements = (await ports.moduleStatements?.read(ports.project, found.path)) ?? [];
  // A file that exports the name itself does not pass on the one an `export *` would bring.
  const way = context.symbolChain ? [context.symbolChain.root, ...context.symbolChain.chain].map((c) => c.file) : [];
  const star = (await shadows(ports, found.path, names[0]!, way)) ? '' : '|^export \\*';
  const named = new RegExp(`${names.map((n) => wholeName(n)).join('|')}${star}`);
  return statements.map((s) => s.content).filter((content) => named.test(content));
}

// The first excerpt that has the name is judged, and every import and export statement as well: the strongest wins.
async function classify(
  found: Found, ports: RepositoryAnalysisPorts, name: string, context: TargetContext, role: CanonicalArtifactRole
): Promise<RelationClassification | undefined> {
  const names = [name, ...aliasesOf(name, context)];
  const statements = await statementsNaming(ports, found, names, context);
  return [referenceExcerpt(found.match.excerpts ?? [], name, found.path), ...statements]
    .map((text) => classifyLineRelation(text, name, found.path, role, context))
    .filter((c): c is RelationClassification => c !== null)
    .sort((a, b) => a.tier - b.tier)[0];
}

/** Every file that refers to the target, with how it does. */
export async function collectReferences(
  target: ResolvedTargetDto, ports: RepositoryAnalysisPorts, context: TargetContext
): Promise<readonly Reference[]> {
  const references: Reference[] = [];
  for (const found of await findFiles(ports, target.name, context)) {
    if (found.path === target.path) continue;
    const role = classifyArtifactRole(found.path);
    const classification = await classify(found, ports, target.name, context, role);
    if (classification && (!found.bindingOnly || BINDINGS.includes(classification.relationType))) references.push({ path: found.path, role, classification });
  }
  return references;
}
