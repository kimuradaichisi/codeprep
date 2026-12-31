/*
 * Copyright 2026 CodePrep Contributors
 */
import { toRepositoryRelativePosixPath } from '../../../../shared/path/pathNormalization';
import type { RawRelationCandidate } from './CandidateAggregator';
import { buildImpactEvidence } from './impactEvidence';
import type { RepositoryAnalysisPorts } from './analysisPorts';
import type { ImpactAnalysisInput, ResolvedTargetDto } from './analysisTypes';
import { classifyArtifactRole, RepositoryTargetResolver, TargetResolutionError } from './RepositoryTargetResolver';

export type MethodSpec = Readonly<{ className: string; methodName: string }>;

export type ImpactTarget = Readonly<{
  /** The target to report. For a method it names the method and points at its declaration. */
  reported: ResolvedTargetDto;
  /** The declaration to search references of. For a method it is the class. */
  searched: ResolvedTargetDto;
  method?: MethodSpec;
}>;

const METHOD_TARGET = /^([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)$/;
/** A file that references both the class and the method, above any class-only reference. */
const METHOD_CALL_SCORE = 100;
/** A file that only shares the method name, for example a caller through an interface. */
const NAME_MATCH_SCORE = 35;

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function parseMethodTarget(target: string): MethodSpec | undefined {
  const [, className, methodName] = METHOD_TARGET.exec(target) ?? [];
  return className && methodName ? { className, methodName } : undefined;
}

const indentOf = (line: string): string => /^\s*/.exec(line)?.[0] ?? '';

const countOf = (text: string, char: string): number => text.split(char).length - 1;

/** True when the line that opens the class body also closes it, as in `class A extends B {}`. */
function closesOnOpeningLine(lines: readonly string[], start: number): boolean {
  const opening = lines.slice(start).find((line) => line.includes('{')) ?? '';
  const code = opening.replace(/\/\*.*?\*\/|\/\/.*$/g, '').trim();
  return /\}\s*;?$/.test(code) && countOf(code, '{') === countOf(code, '}');
}

/** 1-based line of the method declaration among the members of the class, if there is one. */
export function findMethodLine(content: string, spec: MethodSpec): number | undefined {
  const lines = content.split(/\r?\n/);
  const header = new RegExp(`^\\s*(?:export\\s+)?(?:default\\s+)?(?:declare\\s+)?(?:abstract\\s+)?class\\s+${escapeRegExp(spec.className)}(?![\\w$])`);
  const start = lines.findIndex((line) => header.test(line));
  if (start < 0 || closesOnOpeningLine(lines, start)) return undefined;
  const closing = `${indentOf(lines[start]!)}}`;
  const end = lines.findIndex((line, index) => index > start && line.startsWith(closing));
  const body = lines.slice(start + 1, end < 0 ? lines.length : end);
  const found = findMember(body, spec.methodName);
  return found < 0 ? undefined : start + 2 + found;
}

/** Only lines at member depth count, so that calls inside other methods are not declarations. */
function findMember(body: readonly string[], name: string): number {
  const indent = indentOf(body.find((line) => line.trim().length > 0) ?? '');
  const modifiers = '(?:(?:public|private|protected|static|async|override|abstract|readonly|get|set)\\s+)*';
  const tail = '\\??\\s*(?:<.*>)?\\s*(?:\\(|=\\s*(?:async\\s+)?(?:\\(|<|[\\w$]+\\s*=>))';
  const member = new RegExp(`^${indent}(?=\\S)${modifiers}\\*?\\s*${escapeRegExp(name)}${tail}`);
  return body.findIndex((line) => member.test(line));
}

async function resolveMethod(
  spec: MethodSpec,
  ports: RepositoryAnalysisPorts,
  file?: string
): Promise<ImpactTarget> {
  const { project, filesPort, ripgrep } = ports;
  const searched = await RepositoryTargetResolver.resolve('symbol', spec.className, project, filesPort, ripgrep, file);
  const content = await ports.fileContentPort.read(project, searched.path);
  const line = findMethodLine(content ?? '', spec);
  if (line === undefined) {
    throw new TargetResolutionError(
      'TARGET_NOT_FOUND',
      `Method '${spec.methodName}' declaration not found in class '${spec.className}': ${searched.path}`,
      'Verify the class and method names.'
    );
  }
  const location = { startLine: line, endLine: line };
  const name = `${spec.className}.${spec.methodName}`;
  return { searched, method: spec, reported: { ...searched, name, kind: 'method', location } };
}

const withMethodHint = (error: unknown): unknown => {
  if (!(error instanceof TargetResolutionError) || error.code !== 'TARGET_NOT_FOUND') return error;
  const hint = `${error.suggestedAction ?? ''} For a class method, use ClassName.methodName.`.trim();
  return new TargetResolutionError(error.code, error.message, hint, error.candidates);
};

export async function resolveImpactTarget(
  input: ImpactAnalysisInput,
  ports: RepositoryAnalysisPorts
): Promise<ImpactTarget> {
  const method = input.targetType === 'symbol' ? parseMethodTarget(input.target) : undefined;
  if (method) return resolveMethod(method, ports, input.file);
  try {
    const { project, filesPort, ripgrep } = ports;
    const resolved = await RepositoryTargetResolver.resolve(input.targetType, input.target, project, filesPort, ripgrep, input.file);
    return { searched: resolved, reported: resolved };
  } catch (error) {
    throw input.targetType === 'symbol' ? withMethodHint(error) : error;
  }
}

function methodCandidate(path: string, targetPath: string, usesClass: boolean): RawRelationCandidate {
  const relationType = usesClass ? 'method-call' : 'method-name-match';
  const role = classifyArtifactRole(path);
  const detail = usesClass ? `references the class and the method in ${path}` : `references a method of the same name in ${path}`;
  return {
    path,
    relationType,
    direction: 'incoming',
    score: usesClass ? METHOD_CALL_SCORE : NAME_MATCH_SCORE,
    role,
    projectionRole: role === 'TEST' ? 'SUPPORTING' : 'PRIMARY',
    reason: `incoming:${relationType}`,
    evidence: [buildImpactEvidence(relationType, path, targetPath, detail)],
  };
}

/** Files that reference `.method`, ranked by whether they also reference the class. */
export async function collectMethodReferences(
  target: ImpactTarget,
  classReferences: readonly RawRelationCandidate[],
  ports: RepositoryAnalysisPorts
): Promise<RawRelationCandidate[]> {
  if (!target.method || !ports.ripgrep) return [];
  try {
    const query = `\\.${escapeRegExp(target.method.methodName)}([^\\w$]|$)`;
    const result = await ports.ripgrep.search(ports.project, query, 0, 'files');
    const classPaths = new Set(classReferences.map((c) => c.path));
    const paths = new Set(result.matches.map((m) => toRepositoryRelativePosixPath(m.relativePath, ports.project.rootPath)));
    return [...paths]
      .filter((path) => path !== target.searched.path && classifyArtifactRole(path) !== 'DOC')
      .map((path) => methodCandidate(path, target.searched.path, classPaths.has(path)));
  } catch {
    return [];
  }
}
