import { describe, expect, it, vi } from 'vitest';
import type { RepositoryAnalysisPorts } from '../analysisPorts';
import type { ResolvedTargetDto } from '../analysisTypes';
import { SymbolChainResolver } from '../SymbolChainResolver';

const target: ResolvedTargetDto = { targetType: 'symbol', name: 'order', path: 'src/a.ts', kind: 'const', artifactRole: 'IMPLEMENTATION' };

const wrapper = "import { order } from './a';\nexport const order = wrap();";

function createPorts(excerpt: string): RepositoryAnalysisPorts {
  const match = { relativePath: 'src/b.ts', excerpts: [{ startLine: 1, endLine: 2, content: excerpt }] };
  return {
    project: { id: 'p', name: 'p', rootPath: '/repo' },
    filesPort: { list: vi.fn().mockResolvedValue([]) },
    fileContentPort: { canRead: vi.fn(), read: vi.fn().mockResolvedValue(wrapper) },
    ripgrep: { search: vi.fn().mockResolvedValue({ matches: [match] }) },
  } as unknown as RepositoryAnalysisPorts;
}

describe('SymbolChainResolver reading matched files', () => {
  it('does not read a file whose matching lines declare no export of the name', async () => {
    const ports = createPorts('0,order,0,total 0\n1,order,0,total 0');

    const chain = await SymbolChainResolver.resolveChain(target, ports);

    expect(ports.fileContentPort.read).not.toHaveBeenCalled();
    expect(chain.chain).toHaveLength(1);
  });

  it('finds a wrapper whose declaration is in the middle of consecutive matching lines', async () => {
    const ports = createPorts(`// order\nexport const order = wrap();\n// order`);

    const chain = await SymbolChainResolver.resolveChain(target, ports);

    expect(chain.findReexportedSymbol('src/b.ts')?.kind).toBe('wrapper');
  });
});
