/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect, vi } from 'vitest';
import type { Project } from '../../../domain/Project';
import type { RepositoryAnalysisPorts } from '../analysisPorts';
import { TargetResolutionError } from '../RepositoryTargetResolver';
import { InspectRepositoryTargetUseCase } from '../InspectRepositoryTargetUseCase';
import { RelatedRepositoryTargetsUseCase } from '../RelatedRepositoryTargetsUseCase';
import { AnalyzeImpactUseCase } from '../AnalyzeImpactUseCase';

function createMockPorts(): RepositoryAnalysisPorts {
  const project: Project = {
    id: 'test-project',
    name: 'Test Project',
    rootPath: 'D:/work/repo',
  };

  const filesPort = {
    list: vi.fn().mockResolvedValue([
      { relativePath: 'src/order/OrderService.ts', size: 100 },
      { relativePath: 'src/order/OrderController.ts', size: 100 },
      { relativePath: 'src/order/__tests__/OrderService.test.ts', size: 100 },
      { relativePath: 'docs/architecture/order.md', size: 100 },
      { relativePath: 'src/moduleA/sym.ts', size: 100 },
      { relativePath: 'src/moduleB/sym.ts', size: 100 },
    ]),
  };

  const fileContentPort = {
    canRead: vi.fn().mockResolvedValue(true),
    read: vi.fn().mockResolvedValue("import { OrderController } from './OrderController';\nexport class OrderService {}"),
  };

  const dependencyScanner = {
    findDependencies: vi.fn().mockResolvedValue(['src/order/OrderController.ts']),
  };

  const ripgrep = {
    search: vi.fn().mockImplementation(async (_proj, query) => {
      if (query.includes('OrderService')) {
        return {
          matches: [
            {
              relativePath: 'src/order/caller.ts',
              excerpts: [{ startLine: 1, endLine: 1, content: "import { OrderService } from './OrderService';" }],
            },
            {
              relativePath: 'src/order/OrderService.ts',
              excerpts: [{ startLine: 15, endLine: 15, content: 'export class OrderService {' }],
            },
          ],
        };
      }
      if (query.includes('fooCommand')) {
        return {
          matches: [
            { relativePath: 'src/cmd/foo-cmd.ts', excerpts: [{ startLine: 5, endLine: 5, content: 'export const fooCommand = 1;' }] },
          ],
        };
      }
      if (query.includes('foo')) {
        return {
          matches: [
            { relativePath: 'src/cmd/foo-cmd.ts', excerpts: [{ startLine: 5, endLine: 5, content: 'export const fooCommand = 1;' }] },
            { relativePath: 'src/lib/foo.ts', excerpts: [{ startLine: 3, endLine: 3, content: 'export function foo() {}' }] },
          ],
        };
      }
      if (query.includes('ambiguousSym')) {
        return {
          matches: [
            { relativePath: 'src/moduleA/sym.ts', excerpts: [{ startLine: 2, endLine: 2, content: 'export const ambiguousSym = "A";' }] },
            { relativePath: 'src/moduleB/sym.ts', excerpts: [{ startLine: 4, endLine: 4, content: 'export const ambiguousSym = "B";' }] },
          ],
        };
      }
      return { matches: [] };
    }),
  };

  const gitCoChange = {
    recommend: vi.fn().mockResolvedValue([
      { relativePath: 'src/order/OrderController.ts', reason: { score: 0.8, detail: '8 shared commits' } },
    ]),
  };

  return {
    project,
    filesPort: filesPort as any,
    fileContentPort: fileContentPort as any,
    dependencyScanner: dependencyScanner as any,
    ripgrep: ripgrep as any,
    gitCoChange: gitCoChange as any,
  };
}

describe('Repository Analysis UseCases', () => {
  describe('Symbol Resolution Semantics & Regressions', () => {
    it('chooses exact declaration over preceding reference/import', async () => {
      const ports = createMockPorts();
      const useCase = new InspectRepositoryTargetUseCase(ports);
      const res = await useCase.execute({ targetType: 'symbol', target: 'OrderService' });

      expect(res.ok).toBe(true);
      expect(res.result.target.path).toBe('src/order/OrderService.ts');
      expect(res.result.target.location?.startLine).toBe(15);
    });

    it('prevents prefix collision: resolves foo to foo.ts instead of fooCommand in foo-cmd.ts', async () => {
      const ports = createMockPorts();
      const useCase = new InspectRepositoryTargetUseCase(ports);
      const res = await useCase.execute({ targetType: 'symbol', target: 'foo' });

      expect(res.ok).toBe(true);
      expect(res.result.target.path).toBe('src/lib/foo.ts');
      expect(res.result.target.location?.startLine).toBe(3);
    });

    it('throws AMBIGUOUS_SYMBOL with suggestedAction when multiple declarations exist', async () => {
      const ports = createMockPorts();
      const useCase = new InspectRepositoryTargetUseCase(ports);
      try {
        await useCase.execute({ targetType: 'symbol', target: 'ambiguousSym' });
        expect.unreachable('Should have thrown TargetResolutionError');
      } catch (err) {
        expect(err).toBeInstanceOf(TargetResolutionError);
        const trErr = err as TargetResolutionError;
        expect(trErr.code).toBe('AMBIGUOUS_SYMBOL');
        expect(trErr.suggestedAction).toBe('Specify the declaring file with --file.');
        expect(trErr.candidates?.length).toBe(2);
      }
    });

    it('resolves ambiguous symbol when qualified with declaring file', async () => {
      const ports = createMockPorts();
      const useCase = new InspectRepositoryTargetUseCase(ports);
      const res = await useCase.execute({
        targetType: 'symbol',
        target: 'ambiguousSym',
        file: 'src/moduleB/sym.ts',
      });

      expect(res.ok).toBe(true);
      expect(res.result.target.path).toBe('src/moduleB/sym.ts');
      expect(res.result.target.location?.startLine).toBe(4);
    });

    it('throws TARGET_NOT_FOUND when symbol does not exist in declaring file', async () => {
      const ports = createMockPorts();
      const useCase = new InspectRepositoryTargetUseCase(ports);
      await expect(
        useCase.execute({ targetType: 'symbol', target: 'ambiguousSym', file: 'src/order/OrderService.ts' })
      ).rejects.toThrow(TargetResolutionError);
    });

    it('throws TARGET_NOT_FOUND when declaring file does not exist', async () => {
      const ports = createMockPorts();
      const useCase = new InspectRepositoryTargetUseCase(ports);
      await expect(
        useCase.execute({ targetType: 'symbol', target: 'ambiguousSym', file: 'src/nonexistent/file.ts' })
      ).rejects.toThrow(TargetResolutionError);
    });

    it('guarantees deterministic result ordering across multiple executions', async () => {
      const ports = createMockPorts();
      const inspectUc = new InspectRepositoryTargetUseCase(ports);
      const relatedUc = new RelatedRepositoryTargetsUseCase(ports);
      const impactUc = new AnalyzeImpactUseCase(ports);

      const inspect1 = await inspectUc.execute({ targetType: 'symbol', target: 'OrderService' });
      const inspect2 = await inspectUc.execute({ targetType: 'symbol', target: 'OrderService' });
      expect(JSON.stringify(inspect1)).toBe(JSON.stringify(inspect2));

      const rel1 = await relatedUc.execute({ targetType: 'symbol', target: 'OrderService' });
      const rel2 = await relatedUc.execute({ targetType: 'symbol', target: 'OrderService' });
      expect(JSON.stringify(rel1)).toBe(JSON.stringify(rel2));

      const imp1 = await impactUc.execute({ targetType: 'symbol', target: 'OrderService' });
      const imp2 = await impactUc.execute({ targetType: 'symbol', target: 'OrderService' });
      expect(JSON.stringify(imp1)).toBe(JSON.stringify(imp2));

      // Candidates with identical score and role preserve code point order
      const sameTier = imp1.impactCandidates.filter((c) => c.score === imp1.impactCandidates[0]?.score && c.role === imp1.impactCandidates[0]?.role);
      const sameTierPaths = sameTier.map((c) => c.path);
      const expectedSorted = [...sameTierPaths].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      expect(sameTierPaths).toEqual(expectedSorted);
    });

    it('throws TARGET_NOT_FOUND when declaration does not exist', async () => {
      const ports = createMockPorts();
      const useCase = new InspectRepositoryTargetUseCase(ports);
      await expect(
        useCase.execute({ targetType: 'symbol', target: 'nonexistentSymbol' })
      ).rejects.toThrow(TargetResolutionError);
    });

    it('shares the same target resolver across inspect, related, and impact', async () => {
      const ports = createMockPorts();
      const inspectUc = new InspectRepositoryTargetUseCase(ports);
      const relatedUc = new RelatedRepositoryTargetsUseCase(ports);
      const impactUc = new AnalyzeImpactUseCase(ports);

      const inspectRes = await inspectUc.execute({ targetType: 'symbol', target: 'OrderService' });
      const relatedRes = await relatedUc.execute({ targetType: 'symbol', target: 'OrderService' });
      const impactRes = await impactUc.execute({ targetType: 'symbol', target: 'OrderService' });

      expect(inspectRes.result.target.path).toBe('src/order/OrderService.ts');
      expect(relatedRes.target.path).toBe('src/order/OrderService.ts');
      expect(impactRes.target.path).toBe('src/order/OrderService.ts');
    });
  });

  describe('File Inspection, Relations, and Impact', () => {
    it('inspects a file target with relations and POSIX evidence', async () => {
      const ports = createMockPorts();
      const useCase = new InspectRepositoryTargetUseCase(ports);
      const res = await useCase.execute({ targetType: 'file', target: 'src/order/OrderService.ts' });

      expect(res.ok).toBe(true);
      expect(res.result.target.path).toBe('src/order/OrderService.ts');
      expect(res.result.relations.length).toBeGreaterThan(0);
      expect(res.result.related.every((c) => !c.path.includes('\\'))).toBe(true);
    });

    it('related usecase filters by direction', async () => {
      const ports = createMockPorts();
      const useCase = new RelatedRepositoryTargetsUseCase(ports);
      const res = await useCase.execute({ targetType: 'file', target: 'src/order/OrderService.ts', direction: 'outgoing' });

      expect(res.direction).toBe('outgoing');
      expect(res.candidates.every((c) => c.reasons.some((r) => r.startsWith('outgoing:')))).toBe(true);
    });

    it('impact usecase identifies tests and dependents', async () => {
      const ports = createMockPorts();
      const useCase = new AnalyzeImpactUseCase(ports);
      const res = await useCase.execute({ targetType: 'file', target: 'src/order/OrderService.ts' });

      expect(res.count).toBeGreaterThan(0);
      expect(res.impactCandidates.some((c) => c.role === 'TEST')).toBe(true);
    });
  });
});
