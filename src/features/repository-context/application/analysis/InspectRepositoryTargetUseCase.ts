import type { EntryPointCandidate } from '../../domain/EntryPointCandidate';
import type { CanonicalCandidateDto, CanonicalEvidenceDto } from '../contract/CanonicalResultModel';
import type { RepositoryAnalysisPorts } from './analysisPorts';
import type {
  CanonicalRelationDto,
  InspectTargetInput,
  InspectTargetResult,
  ResolvedTargetDto,
} from './analysisTypes';
import { classifyArtifactRole, RepositoryTargetResolver } from './RepositoryTargetResolver';
import { extractRelatedTestEvidences } from '../CandidateEvidenceExtractors';
import { toRepositoryRelativePosixPath } from '../../../../shared/path/pathNormalization';
import {
  compareCandidatesDeterministically,
  compareEvidenceDeterministically,
  compareRelationsDeterministically,
} from './analysisOrdering';

function buildRelationDto(
  type: string,
  dir: 'outgoing' | 'incoming',
  src: string,
  tgt: string,
  detail: string
): CanonicalRelationDto {
  const ev: CanonicalEvidenceDto = {
    id: `${type}:${src}->${tgt}`,
    kind: type,
    path: src,
    relatedPath: tgt,
    detail,
  };
  return {
    relationType: type,
    direction: dir,
    sourcePath: src,
    targetPath: tgt,
    confidence: 'high',
    evidence: [ev],
  };
}

async function collectOutgoingLiveRelations(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts
): Promise<CanonicalRelationDto[]> {
  if (!ports.dependencyScanner || target.targetType !== 'file') return [];
  try {
    const content = await ports.fileContentPort.read(ports.project, target.path);
    if (typeof content !== 'string') return [];
    const deps = await ports.dependencyScanner.findDependencies(target.path, content, ports.project.rootPath);
    return deps.map((d) => buildRelationDto('depends-on', 'outgoing', target.path, d, `Direct import to ${d}`));
  } catch {
    return [];
  }
}

async function collectIncomingLiveRelations(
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
      .slice(0, 15)
      .map((posix) => buildRelationDto('references', 'incoming', posix, target.path, `Reference match in ${posix}`));
  } catch {
    return [];
  }
}

async function collectTestRelations(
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
    return evs.map((e) => buildRelationDto('tests', 'incoming', e.relatedPath ?? '', target.path, e.detail ?? 'Related test file'));
  } catch {
    return [];
  }
}

function toRelatedCandidate(rel: CanonicalRelationDto): CanonicalCandidateDto {
  const relPath = rel.direction === 'outgoing' ? rel.targetPath : rel.sourcePath;
  const isTest = rel.relationType === 'tests';
  return {
    id: relPath,
    path: relPath,
    relativePath: relPath,
    score: 80,
    discoveryScore: 80,
    relevanceScore: 80,
    rank: 1,
    role: classifyArtifactRole(relPath),
    projectionRole: isTest ? 'SUPPORTING' : 'PRIMARY',
    source: 'deterministic',
    reasons: [`${rel.direction}:${rel.relationType}`],
    matchedTerms: [],
    evidence: rel.evidence ?? [],
  };
}

function assembleInspectionResult(
  target: ResolvedTargetDto,
  outgoing: readonly CanonicalRelationDto[],
  incoming: readonly CanonicalRelationDto[],
  tests: readonly CanonicalRelationDto[]
): { relations: CanonicalRelationDto[]; evidence: CanonicalEvidenceDto[]; related: CanonicalCandidateDto[] } {
  const allRelations = [...outgoing, ...incoming, ...tests].sort(compareRelationsDeterministically);
  const evidence = allRelations.flatMap((r) => r.evidence ?? []).sort(compareEvidenceDeterministically);
  const related = allRelations
    .map(toRelatedCandidate)
    .sort(compareCandidatesDeterministically)
    .map((c, i) => ({ ...c, rank: i + 1, score: Math.max(10, 80 - i * 2), relevanceScore: Math.max(10, 80 - i * 2) }));
  return { relations: allRelations, evidence, related };
}

async function collectLiveRelations(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts
): Promise<{ relations: CanonicalRelationDto[]; evidence: CanonicalEvidenceDto[]; related: CanonicalCandidateDto[] }> {
  const [outgoing, incoming, tests] = await Promise.all([
    collectOutgoingLiveRelations(target, ports),
    collectIncomingLiveRelations(target, ports),
    collectTestRelations(target, ports),
  ]);
  return assembleInspectionResult(target, outgoing, incoming, tests);
}

export class InspectRepositoryTargetUseCase {
  constructor(private readonly ports: RepositoryAnalysisPorts) {}

  public async execute(input: InspectTargetInput): Promise<InspectTargetResult> {
    const target = await RepositoryTargetResolver.resolve(
      input.targetType,
      input.target,
      this.ports.project,
      this.ports.filesPort,
      this.ports.ripgrep,
      input.file
    );

    const { relations, evidence, related } = await collectLiveRelations(target, this.ports);

    return {
      schemaVersion: 1,
      ok: true,
      repository: {
        id: this.ports.project.id,
        rootPath: this.ports.project.rootPath,
      },
      result: {
        target,
        relations: Object.freeze(relations),
        evidence: Object.freeze(evidence),
        related: Object.freeze(related),
      },
    };
  }
}
