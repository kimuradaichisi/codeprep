import { searchName, referenceExcerpt } from './namePattern';
import type { EntryPointCandidate } from '../../domain/discovery/EntryPointCandidate';
import type { CanonicalCandidateDto, CanonicalEvidenceDto } from '../contract/CanonicalResultModel';
import type { RepositoryAnalysisPorts } from './analysisPorts';
import type { ImpactAnalysisInput, ImpactAnalysisResult, ResolvedTargetDto } from './analysisTypes';
import { classifyArtifactRole } from './RepositoryTargetResolver';
import { collectMethodReferences, resolveImpactTarget } from './methodImpact';
import { symbolScopeWarnings } from './scopeWarnings';
import { extractRelatedTestEvidences } from '../discovery/CandidateEvidenceExtractors';
import { toRepositoryRelativePosixPath } from '../../../../shared/path/pathNormalization';
import { classifyLineRelation, type RelationClassification, type TargetContext } from './RelationClassifier';
import { aggregateCandidates, type RawRelationCandidate } from './CandidateAggregator';
import type { CanonicalArtifactRole } from '../contract/CanonicalResultModel';
import { SymbolChainResolver, type SymbolIdentity } from './SymbolChainResolver';
import { WorkspacePackageResolver } from './WorkspacePackageResolver';
import { createSearchWarningScope } from './searchWarningScope';
import { orderByPriority, REFERENCE_LIMIT, scoreForRelationType, takeNearestFiles } from './relationPriority';
import { buildImpactEvidence } from './impactEvidence';
import { collectIndirectDependents, type IndirectSearch } from './indirectDependents';
import { candidateTruncationWarnings, sampledIndirectWarnings } from './truncationWarnings';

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
    const query = searchName(target.name.replace(/\.[^.]+$/, ''));
    const result = await ports.ripgrep.search(ports.project, query, 0);
    const candidates: RawRelationCandidate[] = [];
    for (const match of result.matches) {
      const posix = toRepositoryRelativePosixPath(match.relativePath, ports.project.rootPath);
      if (posix === target.path) continue;
      const role = classifyArtifactRole(posix);
      const excerpt = referenceExcerpt(match.excerpts ?? [], target.name, posix);
      const c = classifyLineRelation(excerpt, target.name, posix, role, targetCtx);
      if (!c) continue;
      candidates.push(buildDirectCandidate(posix, role, c, target.path));
    }
    return orderByPriority(candidates, (d) => ({ score: d.score, path: d.path }), target.path);
  } catch {
    return [];
  }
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
    const ordered = orderByPriority(records, (r) => ({ score: r.reason.score, path: r.relativePath }), target.path);
    return ordered.map((r) => ({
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

/** Fixed caps of the sources that are searched before the result limit applies. */
const CO_CHANGE_LIMIT = 5;
const INDIRECT_LIMIT = 10;

type ImpactSources = Readonly<{
  directs: readonly RawRelationCandidate[];
  tests: readonly RawRelationCandidate[];
  coChanges: readonly RawRelationCandidate[];
  indirect: IndirectSearch;
  methods: readonly RawRelationCandidate[];
}>;

async function collectImpactSources(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts,
  targetCtx: TargetContext
): Promise<Omit<ImpactSources, 'methods'>> {
  const [directs, tests, coChanges] = await Promise.all([
    collectDirectDependents(target, ports, targetCtx),
    collectImpactTests(target, ports),
    collectCoChangeImpacts(target, ports),
  ]);
  const indirect = await collectIndirectDependents(directs.slice(0, REFERENCE_LIMIT), target, ports);
  return { directs, tests, coChanges, indirect };
}

const countFiles = (items: readonly RawRelationCandidate[]): number =>
  new Set(items.map((item) => item.path).filter(Boolean)).size;

type ImpactSelection = Readonly<{
  candidates: readonly CanonicalCandidateDto[];
  warnings(searchComplete: boolean): readonly string[];
}>;

function selectImpactCandidates(sources: ImpactSources, targetPath: string, limit: number): ImpactSelection {
  const { directs, tests, coChanges, indirect, methods } = sources;
  const directsUsed = directs.slice(0, REFERENCE_LIMIT);
  const coChangesUsed = coChanges.slice(0, CO_CHANGE_LIMIT);
  const indirectsUsed = takeNearestFiles(indirect.candidates, targetPath, INDIRECT_LIMIT);
  const used = [...directsUsed, ...tests, ...coChangesUsed, ...indirectsUsed, ...methods];
  const candidates = aggregateCandidates(used, limit, targetPath);
  const found = countFiles([...directs, ...tests, ...coChanges, ...indirect.candidates, ...methods]);
  const sampled = indirect.eligible > indirect.searched;
  const caps = [
    { label: 'referencing files', found: directs.length, used: directsUsed.length },
    { label: 'co-changed documents', found: coChanges.length, used: coChangesUsed.length },
    { label: 'indirect dependents', found: countFiles(indirect.candidates), used: countFiles(indirectsUsed), sampled },
  ];
  const cut = { label: 'impact candidates', found, returned: candidates.length, limit, caps, sampled };
  const warnings = (searchComplete: boolean): readonly string[] => [
    ...candidateTruncationWarnings({ ...cut, exact: searchComplete }),
    ...sampledIndirectWarnings(indirect.searched, indirect.eligible),
  ];
  return { candidates, warnings };
}

async function analyzeImpact(input: ImpactAnalysisInput, ports: RepositoryAnalysisPorts) {
  const search = createSearchWarningScope(ports);
  const resolved = await resolveImpactTarget(input, search.ports);
  const targetCtx = await buildTargetContext(resolved.searched, search.ports);
  const direct = await collectImpactSources(resolved.searched, search.ports, targetCtx);
  const methods = await collectMethodReferences(resolved, direct.directs, search.ports);
  const selection = selectImpactCandidates({ ...direct, methods }, resolved.searched.path, input.limit ?? 25);
  const searchWarnings = search.warnings();
  const exact = searchWarnings.length === 0;
  const scope = symbolScopeWarnings(resolved, [...direct.directs, ...methods], exact);
  const warnings = Object.freeze([...searchWarnings, ...selection.warnings(exact), ...scope]);
  return { target: resolved.reported, candidates: selection.candidates, warnings };
}

export class AnalyzeImpactUseCase {
  constructor(private readonly ports: RepositoryAnalysisPorts) {}

  public async execute(input: ImpactAnalysisInput): Promise<ImpactAnalysisResult> {
    const { target, candidates, warnings } = await analyzeImpact(input, this.ports);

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
      warnings,
    };
  }
}
