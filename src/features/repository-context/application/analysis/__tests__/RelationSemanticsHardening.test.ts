/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect, vi } from 'vitest';
import type { Project } from '../../../domain/Project';
import type { EntryPointCandidate } from '../../../domain/discovery/EntryPointCandidate';
import { classifyArtifactRole } from '../RepositoryTargetResolver';
import { extractRelatedTestEvidences } from '../../discovery/CandidateEvidenceExtractors';
import { aggregateCandidates, type RawRelationCandidate } from '../CandidateAggregator';
import { DEFAULT_EXCLUDED_DIR_NAMES } from '../../../../../shared/filesystem/defaultExcludes';
import { AnalyzeImpactUseCase } from '../AnalyzeImpactUseCase';
import { classifyLineRelation } from '../RelationClassifier';
import type { RepositoryAnalysisPorts } from '../analysisPorts';

describe('Phase 7N-D: Relation Semantics & Ranking Quality Hardening', () => {
  describe('Artifact Role Classification (Issue 6)', () => {
    it('classifies read-config.ts as IMPLEMENTATION instead of CONFIG', () => {
      expect(classifyArtifactRole('src/utils/read-config.ts')).toBe('IMPLEMENTATION');
      expect(classifyArtifactRole('packages/config/src/parse.ts')).toBe('IMPLEMENTATION');
      expect(classifyArtifactRole('src/config/loader.ts')).toBe('IMPLEMENTATION');
    });

    it('classifies true configuration files as CONFIG', () => {
      expect(classifyArtifactRole('package.json')).toBe('CONFIG');
      expect(classifyArtifactRole('tsconfig.json')).toBe('CONFIG');
      expect(classifyArtifactRole('tsconfig.build.json')).toBe('CONFIG');
      expect(classifyArtifactRole('vite.config.ts')).toBe('CONFIG');
      expect(classifyArtifactRole('jest.config.js')).toBe('CONFIG');
      expect(classifyArtifactRole('.eslintrc.yaml')).toBe('CONFIG');
    });
  });

  describe('Monorepo Test Boundary Hardening (Issue 5)', () => {
    it('does not match test files from a different package just because names overlap', () => {
      const project: Project = { id: 'p', name: 'proj', rootPath: 'D:/repo' };
      const candidate: EntryPointCandidate = {
        projectId: 'p',
        relativePath: 'packages/config/src/parse.ts',
        score: 100,
        reasons: [],
        matchedTerms: [],
      };
      const allFiles = [
        { relativePath: 'packages/config/src/parse.ts', size: 100 },
        { relativePath: 'packages/config/src/parse.test.ts', size: 100 },
        { relativePath: 'packages/parse/src/index.test.ts', size: 100 },
        { relativePath: 'packages/parse/tests/parse.test.ts', size: 100 },
      ];

      const evidences = extractRelatedTestEvidences(project, candidate, allFiles);
      const matchedPaths = evidences.map((e) => e.relatedPath);

      expect(matchedPaths).toContain('packages/config/src/parse.test.ts');
      expect(matchedPaths).not.toContain('packages/parse/src/index.test.ts');
      expect(matchedPaths).not.toContain('packages/parse/tests/parse.test.ts');
    });
  });

  describe('Candidate Deduplication and Corroboration (Issue 4)', () => {
    it('merges multiple relations for the same path into a single candidate with combined reasons', () => {
      const raw: RawRelationCandidate[] = [
        {
          path: 'src/order/OrderService.test.ts',
          relationType: 'tests',
          direction: 'incoming',
          score: 90,
          role: 'TEST',
          projectionRole: 'SUPPORTING',
          reason: 'related:test',
          evidence: [{ id: 'ev:1', kind: 'test', path: 'src/order/OrderService.test.ts', detail: 'test' }],
        },
        {
          path: 'src/order/OrderService.test.ts',
          relationType: 'calls',
          direction: 'incoming',
          score: 95,
          role: 'TEST',
          projectionRole: 'SUPPORTING',
          reason: 'incoming:calls',
          evidence: [{ id: 'ev:2', kind: 'call', path: 'src/order/OrderService.test.ts', detail: 'call' }],
        },
      ];

      const candidates = aggregateCandidates(raw);
      expect(candidates).toHaveLength(1);
      const first = candidates[0]!;
      expect(first.path).toBe('src/order/OrderService.test.ts');
      expect(first.reasons).toEqual(expect.arrayContaining(['related:test', 'incoming:calls']));
      expect(first.evidence).toHaveLength(2);
      // Corroboration bonus: 95 + 3 = 98
      expect(first.score).toBe(98);
    });

    it('relegates doc-only mentions to RECALL_RESERVE with low score', () => {
      const raw: RawRelationCandidate[] = [
        {
          path: 'README.md',
          relationType: 'mentions',
          direction: 'incoming',
          score: 20,
          role: 'DOC',
          projectionRole: 'RECALL_RESERVE',
          reason: 'incoming:mentions',
          evidence: [{ id: 'ev:doc', kind: 'mention', path: 'README.md', detail: 'mentioned' }],
        },
      ];

      const candidates = aggregateCandidates(raw);
      expect(candidates).toHaveLength(1);
      expect(candidates[0]!.projectionRole).toBe('RECALL_RESERVE');
      expect(candidates[0]!.score).toBe(20);
    });
  });

  describe('Self-Generated Artifacts Exclusion (Issue 1)', () => {
    it('includes .codeprep and codeprep-output in default excluded dir names', () => {
      expect(DEFAULT_EXCLUDED_DIR_NAMES).toContain('.codeprep');
      expect(DEFAULT_EXCLUDED_DIR_NAMES).toContain('codeprep-output');
    });
  });

  describe('Impact Analysis Semantics (Issues 2, 3, 7)', () => {
    it('treats docs as RECALL_RESERVE mentions and code references as PRIMARY', async () => {
      const project: Project = { id: 'test-p', name: 'Test', rootPath: 'D:/repo' };
      const ports: RepositoryAnalysisPorts = {
        project,
        filesPort: {
          list: vi.fn().mockResolvedValue([
            { relativePath: 'src/service.ts', size: 100 },
            { relativePath: 'src/consumer.ts', size: 100 },
            { relativePath: 'README.md', size: 100 },
          ]),
        } as any,
        fileContentPort: {
          canRead: vi.fn().mockResolvedValue(true),
          read: vi.fn().mockResolvedValue(''),
        } as any,
        dependencyScanner: { findDependencies: vi.fn().mockResolvedValue([]) } as any,
        ripgrep: {
          search: vi.fn().mockImplementation(async (_p, query) => {
            if (query.includes('service')) {
              return {
                matches: [
                  {
                    relativePath: 'src/consumer.ts',
                    excerpts: [{ startLine: 1, endLine: 1, content: "import { service } from './service';" }],
                  },
                  {
                    relativePath: 'README.md',
                    excerpts: [{ startLine: 10, endLine: 10, content: 'See service configuration below.' }],
                  },
                ],
              };
            }
            return { matches: [] };
          }),
        } as any,
      };

      const useCase = new AnalyzeImpactUseCase(ports);
      const res = await useCase.execute({ targetType: 'file', target: 'src/service.ts' });

      expect(res.ok).toBe(true);
      const consumer = res.impactCandidates.find((c) => c.path === 'src/consumer.ts');
      const readme = res.impactCandidates.find((c) => c.path === 'README.md');

      expect(consumer).toBeDefined();
      expect(consumer?.projectionRole).toBe('PRIMARY');
      expect(consumer?.reasons).toContain('incoming:imports');

      expect(readme).toBeDefined();
      expect(readme?.projectionRole).toBe('RECALL_RESERVE');
      expect(readme?.score).toBe(20);
    });
  });

  describe('Symbol Binding & False-Positive Elimination (Phase 7N-D Closeout)', () => {
    it('resolves relation for matching module import and rejects same-named symbol from another module', () => {
      const targetCtx = { targetType: 'symbol' as const, targetPath: 'src/a.ts' };

      // b.ts imports readConfig from a.ts -> resolved relation
      const bRes = classifyLineRelation(
        "import { readConfig } from './a';",
        'readConfig',
        'src/b.ts',
        'IMPLEMENTATION',
        targetCtx
      );
      expect(bRes).not.toBeNull();
      expect(bRes?.relationType).toBe('imports');
      expect(bRes?.confidence).toBe('high');

      // c.ts imports readConfig from another.ts -> rejected (null, not a relation to a.ts::readConfig)
      const cRes = classifyLineRelation(
        "import { readConfig } from './another';",
        'readConfig',
        'src/c.ts',
        'IMPLEMENTATION',
        targetCtx
      );
      expect(cRes).toBeNull();

      // d.ts calls readConfig() without verified import binding -> degraded to UNRESOLVED_REFERENCE
      const dRes = classifyLineRelation(
        'const cfg = readConfig();',
        'readConfig',
        'src/d.ts',
        'IMPLEMENTATION',
        targetCtx
      );
      expect(dRes).not.toBeNull();
      expect(dRes?.relationType).toBe('unresolved-reference');
      expect(dRes?.confidence).toBe('low');
    });

    it('excludes false-positive symbol references in InspectRepositoryTargetUseCase', async () => {
      const project: Project = { id: 'test-p', name: 'Test', rootPath: 'D:/repo' };
      const ports: RepositoryAnalysisPorts = {
        project,
        filesPort: {
          list: vi.fn().mockResolvedValue([
            { relativePath: 'src/a.ts', size: 100 },
            { relativePath: 'src/b.ts', size: 100 },
            { relativePath: 'src/c.ts', size: 100 },
            { relativePath: 'src/another.ts', size: 100 },
          ]),
        } as any,
        fileContentPort: {
          canRead: vi.fn().mockResolvedValue(true),
          read: vi.fn().mockResolvedValue('export function readConfig() {}'),
        } as any,
        dependencyScanner: { findDependencies: vi.fn().mockResolvedValue([]) } as any,
        ripgrep: {
          search: vi.fn().mockImplementation(async (_p, query) => {
            if (query.includes('readConfig')) {
              return {
                matches: [
                  {
                    relativePath: 'src/a.ts',
                    excerpts: [{ startLine: 1, endLine: 1, content: 'export function readConfig() {}' }],
                  },
                  {
                    relativePath: 'src/b.ts',
                    excerpts: [{ startLine: 1, endLine: 1, content: "import { readConfig } from './a';" }],
                  },
                  {
                    relativePath: 'src/c.ts',
                    excerpts: [{ startLine: 1, endLine: 1, content: "import { readConfig } from './another';" }],
                  },
                ],
              };
            }
            return { matches: [] };
          }),
        } as any,
      };

      const { InspectRepositoryTargetUseCase } = await import('../InspectRepositoryTargetUseCase');
      const useCase = new InspectRepositoryTargetUseCase(ports);
      const res = await useCase.execute({
        targetType: 'symbol',
        target: 'readConfig',
        file: 'src/a.ts',
      });

      expect(res.ok).toBe(true);
      expect(res.result.target.path).toBe('src/a.ts');

      const relationSources = res.result.relations.map((r) => r.sourcePath);
      expect(relationSources).toContain('src/b.ts');
      expect(relationSources).not.toContain('src/c.ts');
    });
  });
});

