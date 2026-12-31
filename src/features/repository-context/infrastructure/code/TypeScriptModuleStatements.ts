/*
 * Copyright 2026 CodePrep Contributors
 */
import ts from 'typescript';
import type { ModuleStatement, ModuleStatementPort } from '../../application/analysis/analysisPorts';
import type { Project } from '../../domain/Project';
import { isScriptPath } from '../../application/analysis/namePattern';
import { getProjectFileSize, readProjectFile } from '../filesystem/ProjectFileContentReader';

/** A larger source file is not parsed: it is generated or bundled, and parsing it costs too much. */
export const MAX_PARSED_BYTES = 1_000_000;

const specifiers = (names: ts.NamedImports | ts.NamedExports): string => {
  const written = names.elements.map((e) => (e.propertyName ? `${e.propertyName.text} as ${e.name.text}` : e.name.text));
  return `{ ${written.join(', ')} }`;
};

function importText(node: ts.ImportDeclaration, from: string): string | undefined {
  const { name, namedBindings } = node.importClause ?? {};
  const bound = namedBindings && (ts.isNamedImports(namedBindings) ? specifiers(namedBindings) : `* as ${namedBindings.name.text}`);
  const clause = [name?.text, bound].filter(Boolean).join(', ');
  return clause ? `import ${clause} from '${from}';` : undefined;
}

function exportText(node: ts.ExportDeclaration, from: string): string {
  const clause = node.exportClause;
  if (!clause) return `export * from '${from}';`;
  const what = ts.isNamedExports(clause) ? specifiers(clause) : `* as ${clause.name.text}`;
  return `export ${what} from '${from}';`;
}

function statementText(node: ts.Statement): string | undefined {
  if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
    return importText(node, node.moduleSpecifier.text);
  }
  if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
    return exportText(node, node.moduleSpecifier.text);
  }
  return undefined;
}

export function parseModuleStatements(path: string, content: string): readonly ModuleStatement[] {
  const kind = /x$/i.test(path) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(path, content, ts.ScriptTarget.Latest, false, kind);
  return file.statements.flatMap((node) => {
    const text = statementText(node);
    if (!text) return [];
    const start = node.getStart(file);
    return [{ startLine: file.getLineAndCharacterOfPosition(start).line + 1, content: text }];
  });
}

export class TypeScriptModuleStatements implements ModuleStatementPort {
  public async read(project: Project, relativePath: string): Promise<readonly ModuleStatement[]> {
    if (!isScriptPath(relativePath)) return [];
    if ((await getProjectFileSize(project, relativePath)) > MAX_PARSED_BYTES) return [];
    const content = await readProjectFile(project, relativePath);
    return content ? parseModuleStatements(relativePath, content) : [];
  }
}
