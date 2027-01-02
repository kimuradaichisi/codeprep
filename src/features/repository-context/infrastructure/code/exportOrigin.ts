/*
 * Copyright 2026 CodePrep Contributors
 */
import ts from 'typescript';
import type { ExportOrigin } from '../../application/analysis/analysisPorts';

const moduleOf = (node: ts.ImportDeclaration | ts.ExportDeclaration): string | undefined =>
  node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : undefined;

const bound = (name: ts.BindingName): readonly string[] =>
  ts.isIdentifier(name) ? [name.text]
    : name.elements.flatMap((e) => (ts.isOmittedExpression(e) ? [] : bound(e.name)));

function declaredNames(node: ts.Statement): readonly string[] {
  if (ts.isVariableStatement(node)) return node.declarationList.declarations.flatMap((d) => bound(d.name));
  const name = ts.getNameOfDeclaration(node as unknown as ts.Declaration);
  return name && ts.isIdentifier(name) ? [name.text] : [];
}

const isExported = (node: ts.Statement): boolean => {
  const flags = ts.getCombinedModifierFlags(node as unknown as ts.Declaration);
  return Boolean(flags & ts.ModifierFlags.Export) && !(flags & ts.ModifierFlags.Default);
};

/** Where the binding `local` of this file comes from, when an import brought it. */
export function importOf(file: ts.SourceFile, local: string): ExportOrigin | undefined {
  for (const node of file.statements.filter(ts.isImportDeclaration)) {
    const from = moduleOf(node)!;
    const { name, namedBindings } = node.importClause ?? {};
    if (name?.text === local) return { from, name: 'default' };
    if (!namedBindings) continue;
    if (ts.isNamespaceImport(namedBindings)) {
      if (namedBindings.name.text === local) return { from, name: '*' };
      continue;
    }
    const element = namedBindings.elements.find((e) => e.name.text === local);
    if (element) return { from, name: (element.propertyName ?? element.name).text };
  }
  return undefined;
}

function listedOrigin(file: ts.SourceFile, node: ts.ExportDeclaration, name: string): ExportOrigin | undefined {
  const clause = node.exportClause;
  const from = moduleOf(node);
  if (!clause) return undefined;
  if (!ts.isNamedExports(clause)) return clause.name.text === name ? { from, name: '*' } : undefined;
  const element = clause.elements.find((e) => e.name.text === name);
  if (!element) return undefined;
  const original = (element.propertyName ?? element.name).text;
  return from ? { from, name: original } : importOf(file, original) ?? { name: original };
}

/** How the file itself exports `name`, apart from any `export *`. */
export function exportOrigin(path: string, content: string, name: string): ExportOrigin | undefined {
  const kind = /x$/i.test(path) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(path, content, ts.ScriptTarget.Latest, true, kind);
  for (const node of file.statements) {
    if (ts.isExportDeclaration(node)) {
      const origin = listedOrigin(file, node, name);
      if (origin) return origin;
    } else if (isExported(node) && declaredNames(node).includes(name)) {
      return { name };
    }
  }
  return undefined;
}
