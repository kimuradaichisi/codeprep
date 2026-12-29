import { describe, expect, it } from 'vitest';
import { InspectRepositoryTargetUseCase } from '../InspectRepositoryTargetUseCase';
import { RelatedRepositoryTargetsUseCase } from '../RelatedRepositoryTargetsUseCase';
import type { RepositoryAnalysisPorts } from '../analysisPorts';
import { DependencyScanner } from '../../../../engine/application/DependencyScanner';

const sources: Record<string, string> = {
  'src/order.ts': "import { Refund } from './refund';\nimport './gone';\nimport '../../outside';",
  'src/refund.ts': "import { order } from './order';",
};

const ports = {
  project: { id: 'p1', name: 'p', rootPath: '/r' },
  filesPort: { list: async () => Object.keys(sources).map((relativePath) => ({ relativePath, size: 1 })) },
  fileContentPort: { canRead: async () => true, read: async (_p: unknown, rel: string) => sources[rel] },
  dependencyScanner: new DependencyScanner(),
  ripgrep: {
    search: async () => ({
      matches: [{ relativePath: 'src/refund.ts', excerpts: [{ startLine: 1, content: "import { order } from './order';" }] }],
    }),
  },
} as unknown as RepositoryAnalysisPorts;

describe('outgoing dependencies of inspect and related', () => {
  it('returns one related candidate for a file that is both imported and importing', async () => {
    const result = await new RelatedRepositoryTargetsUseCase(ports).execute({ targetType: 'file', target: 'src/order.ts', workspace: '/r' });
    expect(result.candidates.map((c) => c.path)).toEqual(['src/refund.ts']);
    expect(result.candidates[0]?.reasons).toEqual(['outgoing:depends-on', 'incoming:imports']);
  });

  it('reports only existing files as depends-on in inspect', async () => {
    const { result } = await new InspectRepositoryTargetUseCase(ports).execute({ targetType: 'file', target: 'src/order.ts', workspace: '/r' });
    const outgoing = result.relations.filter((r) => r.relationType === 'depends-on').map((r) => r.targetPath);
    expect(outgoing).toEqual(['src/refund.ts']);
    expect(result.related.map((c) => c.path)).toEqual(['src/refund.ts']);
  });
});
