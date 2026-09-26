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

function toRelatedCandidate(rel: CanonicalRelationDto, rank: number): CanonicalCandidateDto {
  const relPath = rel.direction === 'outgoing' ? rel.targetPath : rel.sourcePath;
  const isTest = rel.relationType === 'tests';
  return {
    id: relPath,
    path: relPath,
    relativePath: relPath,
    score: 80 - rank * 2,
    discoveryScore: 80 - rank * 2,
    relevanceScore: 80 - rank * 2,
    rank,
    role: classifyArtifactRole(relPath),
    projectionRole: isTest ? 'SUPPORTING' : 'PRIMARY',
    source: 'deterministic',
    reasons: [`${rel.direction}:${rel.relationType}`],
    matchedTerms: [],
    evidence: rel.evidence ?? [],
  };
}

export class InspectRepositoryTargetUseCase {
  constructor(private readonly ports: RepositoryAnalysisPorts) {}

  public async execute(input: InspectTargetInput): Promise<InspectTargetResult> {
    const target = await RepositoryTargetResolver.resolve(
      input.targetType,
      input.target,
      this.ports.project,
      this.ports.filesPort,
      this.ports.ripgrep
    );

    const [outgoing, incoming, tests] = await Promise.all([
      collectOutgoingLiveRelations(target, this.ports),
      collectIncomingLiveRelations(target, this.ports),
      collectTestRelations(target, this.ports),
    ]);

    const allRelations = [...outgoing, ...incoming, ...tests];
    const evidence = allRelations.flatMap((r) => r.evidence ?? []);
    const related = allRelations.map((r, i) => toRelatedCandidate(r, i + 1));

    return {
      schemaVersion: 1,
      ok: true,
      repository: {
        id: this.ports.project.id,
        rootPath: this.ports.project.rootPath,
      },
      result: {
        target,
        relations: Object.freeze(allRelations),
        evidence: Object.freeze(evidence),
        related: Object.freeze(related),
      },
    };
  }
}
