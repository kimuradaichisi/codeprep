/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect, vi } from 'vitest';
import type { McpContextContainer } from '../../composition';
import {
  handleInspect,
  handleRelated,
  handleImpact,
  INSPECT_TOOL_NAME,
  RELATED_TOOL_NAME,
  IMPACT_TOOL_NAME,
} from '../analysisTools';
import { ALL_TOOLS } from '../../toolRegistry';

function createMockMcpContainer(): McpContextContainer {
  return {
    project: { id: 'test-p', name: 'Test', rootPath: '/repo', excludePatterns: [] },
    discoverUseCase: {} as any,
    enrichUseCase: {} as any,
    buildContextUseCase: {} as any,
    prepareContextUseCase: {} as any,
    formatter: {} as any,
    fileContentPort: {} as any,
    checkStatus: vi.fn(),
    inspectUseCase: {
      execute: vi.fn().mockResolvedValue({
        schemaVersion: 1,
        ok: true,
        repository: { id: 'test-p', rootPath: '/repo' },
        result: {
          target: { targetType: 'file', name: 'order.ts', path: 'src/order.ts', artifactRole: 'IMPLEMENTATION' },
          relations: [],
          evidence: [],
          related: [],
        },
      }),
    } as any,
    relatedUseCase: {
      execute: vi.fn().mockResolvedValue({
        schemaVersion: 1,
        ok: true,
        repository: { id: 'test-p', rootPath: '/repo' },
        target: { targetType: 'file', name: 'order.ts', path: 'src/order.ts', artifactRole: 'IMPLEMENTATION' },
        direction: 'both',
        depth: 1,
        count: 0,
        candidates: [],
      }),
    } as any,
    impactUseCase: {
      execute: vi.fn().mockResolvedValue({
        schemaVersion: 1,
        ok: true,
        repository: { id: 'test-p', rootPath: '/repo' },
        target: { targetType: 'file', name: 'order.ts', path: 'src/order.ts', artifactRole: 'IMPLEMENTATION' },
        count: 0,
        impactCandidates: [],
      }),
    } as any,
  };
}

describe('MCP Analysis Tools (codeprep_inspect, codeprep_related, codeprep_impact)', () => {
  it('registers all three analysis tools in ALL_TOOLS', () => {
    const names = ALL_TOOLS.map((t) => t.name);
    expect(names).toContain(INSPECT_TOOL_NAME);
    expect(names).toContain(RELATED_TOOL_NAME);
    expect(names).toContain(IMPACT_TOOL_NAME);
  });

  it('handleInspect executes inspectUseCase with target arguments and optional file', async () => {
    const container = createMockMcpContainer();
    const res = await handleInspect(container, {
      targetType: 'symbol',
      target: 'OrderService',
      file: 'src/order/OrderService.ts',
    }) as any;

    expect(container.inspectUseCase?.execute).toHaveBeenCalledWith({
      targetType: 'symbol',
      target: 'OrderService',
      file: 'src/order/OrderService.ts',
      limit: undefined,
    });
    expect(res.ok).toBe(true);
  });

  it('handleRelated rejects the retired depth input and no longer offers it', async () => {
    const container = createMockMcpContainer();
    await expect(handleRelated(container, { target: 'src/order.ts', depth: 1 })).rejects.toThrow('"depth" was retired');
    expect(container.relatedUseCase?.execute).not.toHaveBeenCalled();
    const related = ALL_TOOLS.find((t) => t.name === RELATED_TOOL_NAME);
    expect(Object.keys(related!.inputSchema.properties ?? {})).not.toContain('depth');
  });

  it('handleRelated executes relatedUseCase with direction', async () => {
    const container = createMockMcpContainer();
    const res = await handleRelated(container, {
      targetType: 'file',
      target: 'src/order.ts',
      direction: 'outgoing',
    }) as any;

    expect(container.relatedUseCase?.execute).toHaveBeenCalledWith({
      targetType: 'file',
      target: 'src/order.ts',
      direction: 'outgoing',
      limit: undefined,
    });
    expect(res.ok).toBe(true);
  });

  it('handleImpact executes impactUseCase with limit', async () => {
    const container = createMockMcpContainer();
    const res = await handleImpact(container, { targetType: 'symbol', target: 'OrderService', limit: 10 }) as any;

    expect(container.impactUseCase?.execute).toHaveBeenCalledWith({
      targetType: 'symbol',
      target: 'OrderService',
      limit: 10,
    });
    expect(res.ok).toBe(true);
  });
});
