import type { EntryPointCandidate } from '../../domain/discovery/EntryPointCandidate';
import type { CanonicalCandidateDto, CanonicalEvidenceDto } from '../contract/CanonicalResultModel';
import type { RepositoryAnalysisPorts } from './analysisPorts';
import type { ImpactAnalysisInput, ImpactAnalysisResult, ResolvedTargetDto } from './analysisTypes';
import { classifyArtifactRole, RepositoryTargetResolver } from './RepositoryTargetResolver';
import { extractRelatedTestEvidences } from '../discovery/CandidateEvidenceExtractors';
import { toRepositoryRelativePosixPath } from '../../../../shared/path/pathNormalization';
import { classifyLineRelation, type RelationClassification, type TargetContext } from './RelationClassifier';
import { aggregateCandidates, type RawRelationCandidate } from './CandidateAggregator';
import type { CanonicalArtifactRole } from '../contract/CanonicalResultModel';
import { SymbolChainResolver, type SymbolIdentity } from './SymbolChainResolver';
import { WorkspacePackageResolver } from './WorkspacePackageResolver';
import { createSearchWarningScope } from './searchWarningScope';

function buildImpactEvidence(kind: string, path: string, targetPath: string, detail: string): CanonicalEvidenceDto {
  return {
    id: `impact:${kind}:${path}->${targetPath}`,
    kind,
    path,
    relatedPath: targetPath,
    detail,
  };
}

function scoreForRelationType(relType: string): number {
  if (relType === 'calls') return 95;
  if (relType === 'tests') return 90;
  if (relType === 'reexports') return 85;
  if (relType === 'imports' || relType === 'depends-on') return 80;
  if (relType === 'unresolved-reference') return 40;
  return 20;
}

function isChainWrapped(identity?: SymbolIdentity): boolean {
  let curr: SymbolIdentity | undefined = identity;
  while (curr) {
    if (curr.kind === 'wrapper') return true;
    curr = curr.parent;
  }
  return false;
}

function buildDirectCandidate(
  posix: string,
  role: CanonicalArtifactRole,
  c: RelationClassification,
  targetPath: string
): RawRelationCandidate {
  const isWrapperIndirect = isChainWrapped(c.matchedSymbolIdentity);
  const effectiveRelatedPath = c.matchedTargetFile ?? targetPath;

  const directEdge = buildImpactEvidence(
    c.relationType,
    posix,
    effectiveRelatedPath,
    `${c.relationType} in ${posix}`
  );
  const chainEvidences = c.matchedSymbolIdentity?.evidenceChain ?? [];
  const allEvidences = [directEdge, ...chainEvidences];

  return {
    path: posix,
    relationType: c.relationType,
    direction: 'incoming',
    score: isWrapperIndirect ? 78 : scoreForRelationType(c.relationType),
    role,
    projectionRole: role === 'DOC' ? 'RECALL_RESERVE' : role === 'TEST' ? 'SUPPORTING' : 'PRIMARY',
    reason: isWrapperIndirect ? 'indirect:wrapped-import' : `incoming:${c.relationType}`,
    evidence: allEvidences,
  };
}

async function collectDirectDependents(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts,
  targetCtx: TargetContext
): Promise<RawRelationCandidate[]> {
  if (!ports.ripgrep) return [];
  try {
    const query = `\\b${target.name.replace(/\.[^.]+$/, '')}\\b`;
    const result = await ports.ripgrep.search(ports.project, query, 0);
    const candidates: RawRelationCandidate[] = [];
    for (const match of result.matches) {
      const posix = toRepositoryRelativePosixPath(match.relativePath, ports.project.rootPath);
      if (posix === target.path) continue;
      const role = classifyArtifactRole(posix);
      const excerpt = match.excerpts?.[0]?.content ?? '';
      const c = classifyLineRelation(excerpt, target.name, posix, role, targetCtx);
      if (!c) continue;
      candidates.push(buildDirectCandidate(posix, role, c, target.path));
    }
    return candidates.slice(0, 30);
  } catch {
    return [];
  }
}

async function findIndirectCandidatesForBase(
  item: { path: string; base: string },
  targetPath: string,
  directSet: Set<string>,
  ports: RepositoryAnalysisPorts
): Promise<RawRelationCandidate[]> {
  if (!ports.ripgrep) return [];
  try {
    const res = await ports.ripgrep.search(ports.project, `\\b${item.base}\\b`, 0);
    const found: RawRelationCandidate[] = [];
    for (const m of res.matches) {
      const posix = toRepositoryRelativePosixPath(m.relativePath, ports.project.rootPath);
      if (posix === targetPath || directSet.has(posix)) continue;
      const role = classifyArtifactRole(posix);
      if (role === 'DOC') continue;
      found.push({
        path: posix,
        relationType: 'indirect-dependent',
        direction: 'incoming',
        score: 50,
        role,
        projectionRole: 'SUPPORTING',
        reason: 'indirect:dependent-reference',
        evidence: [buildImpactEvidence('indirect-dependent', posix, item.path, `Indirectly depends on ${item.path}`)],
      });
    }
    return found;
  } catch {
    return [];
  }
}

async function collectIndirectDependents(
  directs: readonly RawRelationCandidate[],
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts
): Promise<RawRelationCandidate[]> {
  // For symbol targets, indirect propagation is bound via SymbolChain (re-exports & wrappers).
  // Crude file-basename expansion leaks unrelated symbols and configs.
  if (target.targetType === 'symbol') {
    return [];
  }

  const validConsumers = directs.filter((d) => {
    if (d.role === 'DOC') return false;
    return ['calls', 'imports'].includes(d.relationType);
  });

  const genericBasenames = new Set(['index', 'main', 'cli', 'config', 'types', 'utils']);
  const structuralBases = validConsumers
    .map((d) => ({ path: d.path, base: d.path.split('/').pop()?.replace(/\.[^.]+$/, '') ?? '' }))
    .filter((b) => b.base.length > 2 && !genericBasenames.has(b.base.toLowerCase()))
    .slice(0, 3);
  const directSet = new Set(directs.map((d) => d.path));
  const results: RawRelationCandidate[] = [];
  for (const item of structuralBases) {
    const items = await findIndirectCandidatesForBase(item, target.path, directSet, ports);
    results.push(...items);
  }
  return results.slice(0, 10);
}

async function collectImpactTests(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts
): Promise<RawRelationCandidate[]> {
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
      path: e.relatedPath ?? '',
      relationType: 'tests',
      direction: 'incoming',
      score: 90,
      role: 'TEST',
      projectionRole: 'SUPPORTING',
      reason: 'related:test',
      evidence: [buildImpactEvidence('related-test', e.relatedPath ?? '', target.path, e.detail ?? 'Related test')],
    }));
  } catch {
    return [];
  }
}

async function collectCoChangeImpacts(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts
): Promise<RawRelationCandidate[]> {
  if (!ports.gitCoChange) return [];
  try {
    const records = await ports.gitCoChange.recommend(ports.project, target.path);
    return records.slice(0, 5).map((r) => ({
      path: r.relativePath,
      relationType: 'co-change',
      direction: 'incoming',
      score: Math.round(r.reason.score * 70),
      role: classifyArtifactRole(r.relativePath),
      projectionRole: 'RECALL_RESERVE',
      reason: 'git:co-change',
      evidence: [buildImpactEvidence('git-cochange', r.relativePath, target.path, `Co-changed (${r.reason.detail})`)],
    }));
  } catch {
    return [];
  }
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

async function collectAllImpactCandidates(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts,
  targetCtx: TargetContext,
  limit?: number
): Promise<CanonicalCandidateDto[]> {
  const [directs, tests, coChanges] = await Promise.all([
    collectDirectDependents(target, ports, targetCtx),
    collectImpactTests(target, ports),
    collectCoChangeImpacts(target, ports),
  ]);
  const indirects = await collectIndirectDependents(directs, target, ports);
  const merged = [...directs, ...tests, ...coChanges, ...indirects];
  return aggregateCandidates(merged, limit ?? 25);
}

export class AnalyzeImpactUseCase {
  constructor(private readonly ports: RepositoryAnalysisPorts) {}

  public async execute(input: ImpactAnalysisInput): Promise<ImpactAnalysisResult> {
    const search = createSearchWarningScope(this.ports);
    const target = await RepositoryTargetResolver.resolve(
      input.targetType,
      input.target,
      search.ports.project,
      search.ports.filesPort,
      search.ports.ripgrep,
      input.file
    );
    const targetCtx = await buildTargetContext(target, search.ports);
    const candidates = await collectAllImpactCandidates(target, search.ports, targetCtx, input.limit);

    return {
      schemaVersion: 1,
      ok: true,
      repository: {
        id: this.ports.project.id,
        root: '.',
        rootPath: '.',
      },
      target,
      count: candidates.length,
      impactCandidates: Object.freeze(candidates),
      warnings: search.warnings(),
    };
  }
}
