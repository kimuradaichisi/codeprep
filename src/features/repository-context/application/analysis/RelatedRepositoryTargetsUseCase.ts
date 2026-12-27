import type { EntryPointCandidate } from '../../domain/discovery/EntryPointCandidate';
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
import { extractRelatedTestEvidences } from '../discovery/CandidateEvidenceExtractors';
import { toRepositoryRelativePosixPath } from '../../../../shared/path/pathNormalization';
import { classifyLineRelation, type TargetContext } from './RelationClassifier';
import { aggregateCandidates, type RawRelationCandidate } from './CandidateAggregator';
import { SymbolChainResolver } from './SymbolChainResolver';
import { WorkspacePackageResolver } from './WorkspacePackageResolver';
import { createSearchWarningScope } from './searchWarningScope';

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
  if (!ports.dependencyScanner) return [];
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
      rels.push({
        relationType: c.relationType,
        direction: 'incoming' as const,
        sourcePath: posix,
        targetPath: target.path,
        confidence: c.confidence,
        evidence: [createEvidenceDto(c.relationType, posix, target.path, `${c.relationType} in ${posix}`)],
      });
    }
    return rels.slice(0, 30);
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

function toRawRelationCandidate(rel: CanonicalRelationDto): RawRelationCandidate {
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

async function collectRelatedCandidates(
  target: ResolvedTargetDto,
  direction: RelationDirection,
  limit: number,
  ports: RepositoryAnalysisPorts
): Promise<CanonicalCandidateDto[]> {
  const targetCtx = await buildTargetContext(target, ports);
  const [outgoing, incoming, tests] = await Promise.all([
    collectOutgoingDeps(target, ports),
    collectIncomingRefs(target, ports, targetCtx),
    collectTestEdges(target, ports),
  ]);
  const filtered = filterByDirection([...outgoing, ...incoming, ...tests], direction);
  const rawItems = filtered.map(toRawRelationCandidate);
  return aggregateCandidates(rawItems, limit);
}

/** The depth is not selectable. The result keeps the field for contract compatibility. */
const RESULT_DEPTH = 1;

export class RelatedRepositoryTargetsUseCase {
  constructor(private readonly ports: RepositoryAnalysisPorts) {}

  public async execute(input: RelatedTargetsInput): Promise<RelatedTargetsResult> {
    const search = createSearchWarningScope(this.ports);
    const target = await RepositoryTargetResolver.resolve(
      input.targetType,
      input.target,
      search.ports.project,
      search.ports.filesPort,
      search.ports.ripgrep,
      input.file
    );
    const dir = input.direction ?? 'both';
    const limit = input.limit ?? 20;
    const candidates = await collectRelatedCandidates(target, dir, limit, search.ports);

    return {
      schemaVersion: 1,
      ok: true,
      repository: {
        id: this.ports.project.id,
        root: '.',
        rootPath: '.',
      },
      target,
      direction: dir,
      depth: RESULT_DEPTH,
      count: candidates.length,
      candidates: Object.freeze(candidates),
      warnings: search.warnings(),
    };
  }
}
