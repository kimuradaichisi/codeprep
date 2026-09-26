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

    it('throws AMBIGUOUS_SYMBOL when multiple declarations exist across files', async () => {
      const ports = createMockPorts();
      const useCase = new InspectRepositoryTargetUseCase(ports);
      await expect(
        useCase.execute({ targetType: 'symbol', target: 'ambiguousSym' })
      ).rejects.toThrow(TargetResolutionError);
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
