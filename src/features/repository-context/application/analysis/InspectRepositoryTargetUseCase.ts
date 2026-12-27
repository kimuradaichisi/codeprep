import type { EntryPointCandidate } from '../../domain/discovery/EntryPointCandidate';
import type { CanonicalCandidateDto, CanonicalEvidenceDto } from '../contract/CanonicalResultModel';
import type { RepositoryAnalysisPorts } from './analysisPorts';
import type {
  CanonicalRelationDto,
  InspectTargetInput,
  InspectTargetResult,
  ResolvedTargetDto,
} from './analysisTypes';
import { classifyArtifactRole, RepositoryTargetResolver } from './RepositoryTargetResolver';
import { extractRelatedTestEvidences } from '../discovery/CandidateEvidenceExtractors';
import { toRepositoryRelativePosixPath } from '../../../../shared/path/pathNormalization';
import {
  compareEvidenceDeterministically,
  compareRelationsDeterministically,
} from './analysisOrdering';
import { classifyLineRelation, type TargetContext } from './RelationClassifier';
import { aggregateCandidates, type RawRelationCandidate } from './CandidateAggregator';
import { SymbolChainResolver } from './SymbolChainResolver';
import { WorkspacePackageResolver } from './WorkspacePackageResolver';
import { createSearchWarningScope } from './searchWarningScope';

function buildRelationDto(
  type: string,
  dir: 'outgoing' | 'incoming',
  src: string,
  tgt: string,
  detail: string,
  confidence: 'high' | 'medium' | 'low' = 'high'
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
    confidence,
    evidence: [ev],
  };
}

async function collectOutgoingLiveRelations(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts
): Promise<CanonicalRelationDto[]> {
  if (!ports.dependencyScanner) return [];
  try {
    const content = await ports.fileContentPort.read(ports.project, target.path);
    if (typeof content !== 'string') return [];
    const deps = await ports.dependencyScanner.findDependencies(target.path, content, ports.project.rootPath);
    return deps.map((d) => buildRelationDto('depends-on', 'outgoing', target.path, d, `Direct dependency on ${d}`));
  } catch {
    return [];
  }
}

async function collectIncomingLiveRelations(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts,
  targetCtx: TargetContext
): Promise<CanonicalRelationDto[]> {
  if (!ports.ripgrep) return [];
  try {
    const query = `\\b${target.name.replace(/\.[^.]+$/, '')}\\b`;
    const result = await ports.ripgrep.search(ports.project, query, 0);
    const rels: CanonicalRelationDto[] = [];
    for (const match of result.matches) {
      const posix = toRepositoryRelativePosixPath(match.relativePath, ports.project.rootPath);
      if (posix === target.path) continue;
      const role = classifyArtifactRole(posix);
      const excerpt = match.excerpts?.[0]?.content ?? '';
      const c = classifyLineRelation(excerpt, target.name, posix, role, targetCtx);
      if (!c) continue;
      rels.push(buildRelationDto(c.relationType, 'incoming', posix, target.path, `${c.relationType} in ${posix}`, c.confidence));
    }
    return rels.slice(0, 30);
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

function toRawCandidate(rel: CanonicalRelationDto): RawRelationCandidate {
  const relPath = rel.direction === 'outgoing' ? rel.targetPath : rel.sourcePath;
  const role = classifyArtifactRole(relPath);
  let score = 60;
  if (rel.relationType === 'calls') score = 95;
  else if (rel.relationType === 'tests') score = 90;
  else if (rel.relationType === 'reexports') score = 85;
  else if (rel.relationType === 'imports' || rel.relationType === 'depends-on') score = 80;
  else if (rel.relationType === 'unresolved-reference') score = 40;
  else if (rel.relationType === 'mentions') score = 20;

  return {
    path: relPath,
    relationType: rel.relationType,
    direction: rel.direction,
    score,
    role,
    projectionRole: role === 'DOC' ? 'RECALL_RESERVE' : role === 'TEST' ? 'SUPPORTING' : 'PRIMARY',
    reason: `${rel.direction}:${rel.relationType}`,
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
  const rawCandidates = allRelations.map(toRawCandidate);
  const related = aggregateCandidates(rawCandidates, 20);
  return { relations: allRelations, evidence, related };
}

async function buildTargetContext(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts
): Promise<TargetContext> {
  const workspacePackages = await new WorkspacePackageResolver(ports).getWorkspacePackages();
  const symbolChain = await SymbolChainResolver.resolveChain(target, ports, workspacePackages);
  return {
    targetType: target.targetType,
    targetPath: target.path,
    symbolChain,
    workspacePackages,
  };
}

async function collectLiveRelations(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts
): Promise<{ relations: CanonicalRelationDto[]; evidence: CanonicalEvidenceDto[]; related: CanonicalCandidateDto[] }> {
  const targetCtx = await buildTargetContext(target, ports);
  const [outgoing, incoming, tests] = await Promise.all([
    collectOutgoingLiveRelations(target, ports),
    collectIncomingLiveRelations(target, ports, targetCtx),
    collectTestRelations(target, ports),
  ]);
  return assembleInspectionResult(target, outgoing, incoming, tests);
}

export class InspectRepositoryTargetUseCase {
  constructor(private readonly ports: RepositoryAnalysisPorts) {}

  public async execute(input: InspectTargetInput): Promise<InspectTargetResult> {
    const search = createSearchWarningScope(this.ports);
    const target = await RepositoryTargetResolver.resolve(
      input.targetType,
      input.target,
      search.ports.project,
      search.ports.filesPort,
      search.ports.ripgrep,
      input.file
    );

    const { relations, evidence, related } = await collectLiveRelations(target, search.ports);

    return {
      schemaVersion: 1,
      ok: true,
      repository: {
        id: this.ports.project.id,
        root: '.',
        rootPath: '.',
      },
      result: {
        target,
        relations: Object.freeze(relations),
        evidence: Object.freeze(evidence),
        related: Object.freeze(related),
      },
      warnings: search.warnings(),
    };
  }
}
