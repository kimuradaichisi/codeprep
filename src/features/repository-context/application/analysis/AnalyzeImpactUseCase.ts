/*
 * Copyright 2026 CodePrep Contributors
 */
import type { EntryPointCandidate } from '../../domain/EntryPointCandidate';
import type {
  CanonicalArtifactRole,
  CanonicalCandidateDto,
  CanonicalEvidenceDto,
  CanonicalProjectionRole,
} from '../contract/CanonicalResultModel';
import type { RepositoryAnalysisPorts } from './analysisPorts';
import type {
  ImpactAnalysisInput,
  ImpactAnalysisResult,
  ResolvedTargetDto,
} from './analysisTypes';
import { classifyArtifactRole, RepositoryTargetResolver } from './RepositoryTargetResolver';
import { extractRelatedTestEvidences } from '../CandidateEvidenceExtractors';
import { toRepositoryRelativePosixPath } from '../../../../shared/path/pathNormalization';
import { compareCandidatesDeterministically, compareStringCodePoint } from './analysisOrdering';

interface ImpactItem {
  readonly path: string;
  readonly reason: string;
  readonly role: CanonicalArtifactRole;
  readonly projectionRole: CanonicalProjectionRole;
  readonly score: number;
  readonly evidence: readonly CanonicalEvidenceDto[];
}

function buildImpactEvidence(kind: string, path: string, targetPath: string, detail: string): CanonicalEvidenceDto {
  return {
    id: `impact:${kind}:${path}->${targetPath}`,
    kind,
    path,
    relatedPath: targetPath,
    detail,
  };
}

async function collectDependentFiles(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts
): Promise<ImpactItem[]> {
  if (!ports.ripgrep) return [];
  try {
    const query = target.name.replace(/\.[^.]+$/, '');
    const result = await ports.ripgrep.search(ports.project, query, 0);
    return result.matches
      .map((m) => toRepositoryRelativePosixPath(m.relativePath, ports.project.rootPath))
      .filter((p) => p !== target.path)
      .slice(0, 15)
      .map((posix) => ({
        path: posix,
        reason: 'incoming:dependent-reference',
        role: classifyArtifactRole(posix),
        projectionRole: 'PRIMARY' as const,
        score: 90,
        evidence: [buildImpactEvidence('dependent-reference', posix, target.path, `Direct reference to ${target.name}`)],
      }));
  } catch {
    return [];
  }
}

async function collectImpactTests(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts
): Promise<ImpactItem[]> {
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
      reason: 'related:test',
      role: 'TEST' as const,
      projectionRole: 'SUPPORTING' as const,
      score: 85,
      evidence: [buildImpactEvidence('related-test', e.relatedPath ?? '', target.path, e.detail ?? 'Related test file')],
    }));
  } catch {
    return [];
  }
}

async function collectCoChangeImpacts(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts
): Promise<ImpactItem[]> {
  if (!ports.gitCoChange) return [];
  try {
    const records = await ports.gitCoChange.recommend(ports.project, target.path);
    return records.slice(0, 5).map((r) => ({
      path: r.relativePath,
      reason: 'git:co-change',
      role: classifyArtifactRole(r.relativePath),
      projectionRole: 'RECALL_RESERVE' as const,
      score: Math.round(r.reason.score * 70),
      evidence: [buildImpactEvidence('git-cochange', r.relativePath, target.path, `Co-changed in git history (${r.reason.detail})`)],
    }));
  } catch {
    return [];
  }
}

function deduplicateImpactItems(items: readonly ImpactItem[]): ImpactItem[] {
  const seen = new Map<string, ImpactItem>();
  for (const item of items) {
    if (!item.path) continue;
    const existing = seen.get(item.path);
    if (!existing || item.score > existing.score) {
      seen.set(item.path, item);
    }
  }
  return Array.from(seen.values()).sort((a, b) => b.score - a.score || compareStringCodePoint(a.path, b.path));
}

function toImpactCandidateDto(item: ImpactItem, rank: number): CanonicalCandidateDto {
  return {
    id: item.path,
    path: item.path,
    relativePath: item.path,
    score: item.score,
    discoveryScore: item.score,
    relevanceScore: item.score,
    rank,
    role: item.role,
    projectionRole: item.projectionRole,
    source: 'deterministic',
    reasons: [item.reason],
    matchedTerms: [],
    evidence: item.evidence,
  };
}

async function collectAllImpactItems(
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts
): Promise<ImpactItem[]> {
  const [dependents, tests, coChanges] = await Promise.all([
    collectDependentFiles(target, ports),
    collectImpactTests(target, ports),
    collectCoChangeImpacts(target, ports),
  ]);
  return deduplicateImpactItems([...dependents, ...tests, ...coChanges]);
}

function buildImpactCandidates(
  items: readonly ImpactItem[],
  limit: number
): CanonicalCandidateDto[] {
  return items
    .map((item, i) => toImpactCandidateDto(item, i + 1))
    .sort(compareCandidatesDeterministically)
    .slice(0, limit)
    .map((c, i) => ({ ...c, rank: i + 1 }));
}

export class AnalyzeImpactUseCase {
  constructor(private readonly ports: RepositoryAnalysisPorts) {}

  public async execute(input: ImpactAnalysisInput): Promise<ImpactAnalysisResult> {
    const target = await RepositoryTargetResolver.resolve(
      input.targetType,
      input.target,
      this.ports.project,
      this.ports.filesPort,
      this.ports.ripgrep,
      input.file
    );
    const limit = input.limit ?? 25;
    const merged = await collectAllImpactItems(target, this.ports);
    const candidates = buildImpactCandidates(merged, limit);

    return {
      schemaVersion: 1,
      ok: true,
      repository: {
        id: this.ports.project.id,
        rootPath: this.ports.project.rootPath,
      },
      target,
      count: candidates.length,
      impactCandidates: Object.freeze(candidates),
    };
  }
}
