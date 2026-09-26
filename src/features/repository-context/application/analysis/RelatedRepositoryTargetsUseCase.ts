/*
 * Copyright 2026 CodePrep Contributors
 */
import type { EntryPointCandidate } from '../../domain/EntryPointCandidate';
import type { CanonicalCandidateDto, CanonicalEvidenceDto } from '../contract/CanonicalResultModel';
import type { RepositoryAnalysisPorts } from './analysisPorts';
import type {
  CanonicalRelationDto,
  RelatedTargetsInput,
  RelatedTargetsResult,
  ResolvedTargetDto,
  RelationDirection,
} from './analysisTypes';
import { classifyArtifactRole, RepositoryTargetResolver } from './RepositoryTargetResolver';
import { extractRelatedTestEvidences } from '../CandidateEvidenceExtractors';
import { toRepositoryRelativePosixPath } from '../../../../shared/path/pathNormalization';
import { compareCandidatesDeterministically } from './analysisOrdering';

function createEvidenceDto(
  kind: string,
  src: string,
  tgt: string,
  detail: string
): CanonicalEvidenceDto {
  return {
    id: `${kind}:${src}->${tgt}`,
    kind,
    path: src,
    relatedPath: tgt,
    detail,
  };
}

async function collectOutgoingDeps(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts
): Promise<CanonicalRelationDto[]> {
  if (!ports.dependencyScanner || target.targetType !== 'file') return [];
  try {
    const content = await ports.fileContentPort.read(ports.project, target.path);
    if (typeof content !== 'string') return [];
    const deps = await ports.dependencyScanner.findDependencies(target.path, content, ports.project.rootPath);
    return deps.map((d) => ({
      relationType: 'depends-on',
      direction: 'outgoing' as const,
      sourcePath: target.path,
      targetPath: d,
      confidence: 'high' as const,
      evidence: [createEvidenceDto('depends-on', target.path, d, `Direct dependency on ${d}`)],
    }));
  } catch {
    return [];
  }
}

async function collectIncomingRefs(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts
): Promise<CanonicalRelationDto[]> {
  if (!ports.ripgrep) return [];
  try {
    const query = target.name.replace(/\.[^.]+$/, '');
    const result = await ports.ripgrep.search(ports.project, query, 0);
    return result.matches
      .map((m) => toRepositoryRelativePosixPath(m.relativePath, ports.project.rootPath))
      .filter((p) => p !== target.path)
      .slice(0, 20)
      .map((posix) => ({
        relationType: 'references',
        direction: 'incoming' as const,
        sourcePath: posix,
        targetPath: target.path,
        confidence: 'medium' as const,
        evidence: [createEvidenceDto('references', posix, target.path, `Reference match in ${posix}`)],
      }));
  } catch {
    return [];
  }
}

async function collectTestEdges(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts
): Promise<CanonicalRelationDto[]> {
  try {
    const allFiles = await ports.filesPort.list(ports.project);
    const candidate: EntryPointCandidate = {
      projectId: ports.project.id,
      relativePath: target.path,
      score: 100,
      reasons: [],
      matchedTerms: [],
    };
    const evs = extractRelatedTestEvidences(ports.project, candidate, allFiles);
    return evs.map((e) => ({
      relationType: 'tests',
      direction: 'incoming' as const,
      sourcePath: e.relatedPath ?? '',
      targetPath: target.path,
      confidence: 'high' as const,
      evidence: [createEvidenceDto('tests', e.relatedPath ?? '', target.path, e.detail ?? 'Related test')],
    }));
  } catch {
    return [];
  }
}

function filterByDirection(
  relations: readonly CanonicalRelationDto[],
  direction: RelationDirection
): readonly CanonicalRelationDto[] {
  if (direction === 'both') return relations;
  return relations.filter((r) => r.direction === direction);
}

function computeCandidateScore(rel: CanonicalRelationDto): number {
  if (rel.relationType === 'tests') return 85;
  if (rel.relationType === 'depends-on') return 80;
  if (rel.relationType === 'references') return 70;
  return 60;
}

function toCandidateDto(rel: CanonicalRelationDto, rank: number): CanonicalCandidateDto {
  const relPath = rel.direction === 'outgoing' ? rel.targetPath : rel.sourcePath;
  const score = computeCandidateScore(rel);
  const isTest = rel.relationType === 'tests';
  return {
    id: relPath,
    path: relPath,
    relativePath: relPath,
    score,
    discoveryScore: score,
    relevanceScore: score,
    rank,
    role: classifyArtifactRole(relPath),
    projectionRole: isTest ? 'SUPPORTING' : 'PRIMARY',
    source: 'deterministic',
    reasons: [`${rel.direction}:${rel.relationType}`],
    matchedTerms: [],
    evidence: rel.evidence ?? [],
  };
}

async function collectRelatedCandidates(
  target: ResolvedTargetDto,
  direction: RelationDirection,
  limit: number,
  ports: RepositoryAnalysisPorts
): Promise<CanonicalCandidateDto[]> {
  const [outgoing, incoming, tests] = await Promise.all([
    collectOutgoingDeps(target, ports),
    collectIncomingRefs(target, ports),
    collectTestEdges(target, ports),
  ]);
  const filtered = filterByDirection([...outgoing, ...incoming, ...tests], direction);
  return filtered
    .map((r, i) => toCandidateDto(r, i + 1))
    .sort(compareCandidatesDeterministically)
    .slice(0, limit)
    .map((c, i) => ({ ...c, rank: i + 1 }));
}

export class RelatedRepositoryTargetsUseCase {
  constructor(private readonly ports: RepositoryAnalysisPorts) {}

  public async execute(input: RelatedTargetsInput): Promise<RelatedTargetsResult> {
    const target = await RepositoryTargetResolver.resolve(
      input.targetType,
      input.target,
      this.ports.project,
      this.ports.filesPort,
      this.ports.ripgrep,
      input.file
    );
    const dir = input.direction ?? 'both';
    const depth = Math.min(Math.max(input.depth ?? 1, 1), 2);
    const limit = input.limit ?? 20;
    const candidates = await collectRelatedCandidates(target, dir, limit, this.ports);

    return {
      schemaVersion: 1,
      ok: true,
      repository: {
        id: this.ports.project.id,
        rootPath: this.ports.project.rootPath,
      },
      target,
      direction: dir,
      depth,
      count: candidates.length,
      candidates: Object.freeze(candidates),
    };
  }
}
