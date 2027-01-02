/*
 * Copyright 2026 CodePrep Contributors
 */
import ts from 'typescript';
import type { ExportOrigin, LaterDeclaration, ModuleStatement, ModuleStatementPort } from '../../application/analysis/analysisPorts';
import type { Project } from '../../domain/Project';
import { isScriptPath } from '../../application/analysis/namePattern';
import { getProjectFileSize, readProjectFile } from '../filesystem/ProjectFileContentReader';
import { laterDeclarations } from './laterDeclarations';
import { exportOrigin, importOf } from './exportOrigin';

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

/** `export { a as b }` of a name imported by name, as the `export ... from` it amounts to. */
function passedOnText(node: ts.ExportDeclaration, file: ts.SourceFile): readonly string[] {
  const clause = node.exportClause;
  if (!clause || !ts.isNamedExports(clause)) return [];
  return clause.elements.flatMap((element) => {
    const origin = importOf(file, (element.propertyName ?? element.name).text);
    if (!origin?.from || origin.name === '*' || origin.name === 'default') return [];
    const exported = element.name.text;
    const written = origin.name === exported ? exported : `${origin.name} as ${exported}`;
    return [`export { ${written} } from '${origin.from}';`];
  });
}

function statementText(node: ts.Statement, file: ts.SourceFile): readonly string[] {
  if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
    const text = importText(node, node.moduleSpecifier.text);
    return text ? [text] : [];
  }
  if (!ts.isExportDeclaration(node)) return [];
  if (!node.moduleSpecifier) return passedOnText(node, file);
  return ts.isStringLiteral(node.moduleSpecifier) ? [exportText(node, node.moduleSpecifier.text)] : [];
}

export function parseModuleStatements(path: string, content: string): readonly ModuleStatement[] {
  const kind = /x$/i.test(path) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(path, content, ts.ScriptTarget.Latest, false, kind);
  return file.statements.flatMap((node) => {
    const startLine = () => file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
    return statementText(node, file).map((content) => ({ startLine: startLine(), content }));
  });
}

async function parsable(project: Project, relativePath: string): Promise<string | undefined> {
  if (!isScriptPath(relativePath)) return undefined;
  if ((await getProjectFileSize(project, relativePath)) > MAX_PARSED_BYTES) return undefined;
  return (await readProjectFile(project, relativePath)) || undefined;
}

export class TypeScriptModuleStatements implements ModuleStatementPort {
  public async read(project: Project, relativePath: string): Promise<readonly ModuleStatement[]> {
    const content = await parsable(project, relativePath);
    return content ? parseModuleStatements(relativePath, content) : [];
  }

  public async ownExport(project: Project, relativePath: string, name: string): Promise<ExportOrigin | undefined> {
    const content = await parsable(project, relativePath);
    return content ? exportOrigin(relativePath, content, name) : undefined;
  }

  public async laterDeclarations(project: Project, relativePath: string, name: string): Promise<readonly LaterDeclaration[]> {
    const content = await parsable(project, relativePath);
    return content ? laterDeclarations(relativePath, content, name) : [];
  }
}
