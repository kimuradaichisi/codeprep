/*
 * Copyright 2026 CodePrep Contributors
 */
import { searchName } from './namePattern';
import type { ResolvedTargetDto } from './analysisTypes';
import type { RepositoryAnalysisPorts } from './analysisPorts';
import type { RawRelationCandidate } from './CandidateAggregator';
import { classifyArtifactRole } from './RepositoryTargetResolver';
import { toRepositoryRelativePosixPath } from '../../../../shared/path/pathNormalization';
import { buildImpactEvidence } from './impactEvidence';

/** How many referencing files are followed to find indirect dependents. */
const INDIRECT_BASE_LIMIT = 3;
const GENERIC_BASENAMES = new Set(['index', 'main', 'cli', 'config', 'types', 'utils']);

export type IndirectSearch = Readonly<{
  candidates: readonly RawRelationCandidate[];
  searched: number;
  eligible: number;
}>;

type Base = Readonly<{ path: string; base: string }>;

async function findIndirectCandidatesForBase(
  item: Base,
  targetPath: string,
  directSet: Set<string>,
  ports: RepositoryAnalysisPorts
): Promise<RawRelationCandidate[]> {
  if (!ports.ripgrep) return [];
  try {
    const res = await ports.ripgrep.search(ports.project, searchName(item.base), 0, 'files');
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

function eligibleBases(directs: readonly RawRelationCandidate[]): readonly Base[] {
  return directs
    .filter((d) => d.role !== 'DOC' && ['calls', 'imports'].includes(d.relationType))
    .map((d) => ({ path: d.path, base: d.path.split('/').pop()?.replace(/\.[^.]+$/, '') ?? '' }))
    .filter((b) => b.base.length > 2 && !GENERIC_BASENAMES.has(b.base.toLowerCase()));
}

export async function collectIndirectDependents(
  directs: readonly RawRelationCandidate[],
  target: ResolvedTargetDto,
  ports: RepositoryAnalysisPorts
): Promise<IndirectSearch> {
  // For symbol targets, indirect propagation is bound via SymbolChain (re-exports & wrappers).
  // Crude file-basename expansion leaks unrelated symbols and configs.
  if (target.targetType === 'symbol') return { candidates: [], searched: 0, eligible: 0 };

  const bases = eligibleBases(directs);
  const searched = bases.slice(0, INDIRECT_BASE_LIMIT);
  const directSet = new Set(directs.map((d) => d.path));
  const candidates: RawRelationCandidate[] = [];
  for (const item of searched) {
    candidates.push(...(await findIndirectCandidatesForBase(item, target.path, directSet, ports)));
  }
  return { candidates, searched: searched.length, eligible: bases.length };
}
