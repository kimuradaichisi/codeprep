/*
 * Copyright 2026 CodePrep Contributors
 */
import ts from 'typescript';
import type { LaterDeclaration } from '../../application/analysis/analysisPorts';

const isExportedStatement = (list: ts.VariableDeclarationList): boolean =>
  ts.isVariableStatement(list.parent) &&
  (list.parent.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false);

function laterNamed(file: ts.SourceFile, list: ts.VariableDeclarationList, name: string): readonly LaterDeclaration[] {
  if (!ts.isVariableStatement(list.parent)) return [];
  return list.declarations.slice(1).flatMap((d) => {
    if (!ts.isIdentifier(d.name) || d.name.text !== name) return [];
    const line = file.getLineAndCharacterOfPosition(d.name.getStart(file)).line + 1;
    return [{ line, exported: isExportedStatement(list) }];
  });
}

/** Where `name` is the second or a later variable of a statement, however the statement is laid out. */
export function laterDeclarations(path: string, content: string, name: string): readonly LaterDeclaration[] {
  const kind = /x$/i.test(path) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(path, content, ts.ScriptTarget.Latest, true, kind);
  const found: LaterDeclaration[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclarationList(node)) found.push(...laterNamed(file, node, name));
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}
