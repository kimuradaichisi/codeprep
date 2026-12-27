/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { dispatchCli } from '../dispatcher';
import { CANONICAL_COMMAND_CATALOG } from '../catalog/commandCatalog';
import type { RepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';

describe('CLI Analysis Commands (inspect, related, impact)', () => {
  let stdoutChunks: string[] = [];
  const originalWrite = process.stdout.write;
  const originalExitCode = process.exitCode;

  beforeEach(() => {
    stdoutChunks = [];
    process.stdout.write = vi.fn().mockImplementation((chunk: unknown) => {
      stdoutChunks.push(String(chunk));
      return true;
    });
    process.exitCode = undefined;
  });

  afterEach(() => {
    process.stdout.write = originalWrite;
    process.exitCode = originalExitCode;
  });

  function createMockContainer(): RepositoryContextContainer {
    const mockInspect = {
      execute: vi.fn().mockResolvedValue({
        schemaVersion: 1,
        ok: true,
        repository: { id: 'test', rootPath: '/repo' },
        result: {
          target: { targetType: 'file', name: 'order.ts', path: 'src/order.ts', artifactRole: 'IMPLEMENTATION' },
          relations: [],
          evidence: [],
          related: [],
        },
      }),
    };
    const mockRelated = {
      execute: vi.fn().mockResolvedValue({
        schemaVersion: 1,
        ok: true,
        repository: { id: 'test', rootPath: '/repo' },
        target: { targetType: 'file', name: 'order.ts', path: 'src/order.ts', artifactRole: 'IMPLEMENTATION' },
        direction: 'both',
        depth: 1,
        count: 0,
        candidates: [],
      }),
    };
    const mockImpact = {
      execute: vi.fn().mockResolvedValue({
        schemaVersion: 1,
        ok: true,
        repository: { id: 'test', rootPath: '/repo' },
        target: { targetType: 'file', name: 'order.ts', path: 'src/order.ts', artifactRole: 'IMPLEMENTATION' },
        count: 0,
        impactCandidates: [],
      }),
    };

    return {
      project: { id: 'test', name: 'Test', rootPath: '/repo', excludePatterns: [] },
      discoverUseCase: {} as any,
      enrichUseCase: {} as any,
      buildContextUseCase: {} as any,
      prepareContextUseCase: {} as any,
      inspectUseCase: mockInspect as any,
      relatedUseCase: mockRelated as any,
      impactUseCase: mockImpact as any,
      formatter: {} as any,
      fileContentPort: {} as any,
      filesPort: {} as any,
      structuredKnowledgeStore: {} as any,
      semanticStore: {} as any,
      embeddingAdapter: {} as any,
      textSearchProbe: {} as any,
    };
  }

  it('catalog includes inspect, related, impact commands', () => {
    const names = CANONICAL_COMMAND_CATALOG.map((c) => c.name);
    expect(names).toContain('inspect');
    expect(names).toContain('related');
    expect(names).toContain('impact');
  });

  it('runs codeprep inspect with canonical syntax and outputs structured JSON', async () => {
    const container = createMockContainer();
    await dispatchCli(['inspect', 'src/order.ts', '--format', 'json'], () => container);

    expect(stdoutChunks.length).toBeGreaterThan(0);
    const parsed = JSON.parse(stdoutChunks.join(''));
    expect(parsed.ok).toBe(true);
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.result.target.path).toBe('src/order.ts');
  });

  it('runs codeprep related with canonical syntax and outputs structured JSON', async () => {
    const container = createMockContainer();
    await dispatchCli(['related', 'src/order.ts', '--direction', 'incoming', '--format', 'json'], () => container);

    expect(stdoutChunks.length).toBeGreaterThan(0);
    const parsed = JSON.parse(stdoutChunks.join(''));
    expect(parsed.ok).toBe(true);
    expect(parsed.direction).toBe('both');
  });

  it('runs codeprep impact with canonical qualified symbol syntax', async () => {
    const container = createMockContainer();
    await dispatchCli([
      'impact', 'readConfig', '--type', 'symbol', '--file', 'packages/config/src/parse.ts', '--format', 'json',
    ], () => container);

    expect(container.impactUseCase.execute).toHaveBeenCalledWith({
      targetType: 'symbol',
      target: 'readConfig',
      file: 'packages/config/src/parse.ts',
      limit: 25,
      workspace: expect.any(String),
    });
  });

  it('runs codeprep inspect with canonical qualified symbol syntax', async () => {
    const container = createMockContainer();
    await dispatchCli([
      'inspect', 'readConfig', '--type', 'symbol', '--file', 'packages/config/src/parse.ts', '--format', 'json',
    ], () => container);

    expect(container.inspectUseCase.execute).toHaveBeenCalledWith({
      targetType: 'symbol',
      target: 'readConfig',
      file: 'packages/config/src/parse.ts',
      workspace: expect.any(String),
    });
  });

  it('supports positional type alias syntax (codeprep inspect file <path>, codeprep impact symbol <name>)', async () => {
    const container = createMockContainer();
    await dispatchCli(['inspect', 'file', 'src/order.ts', '--format', 'json'], () => container);
    expect(container.inspectUseCase.execute).toHaveBeenCalledWith(expect.objectContaining({
      targetType: 'file',
      target: 'src/order.ts',
    }));

    await dispatchCli(['impact', 'symbol', 'OrderService', '--format', 'json'], () => container);
    expect(container.impactUseCase.execute).toHaveBeenCalledWith(expect.objectContaining({
      targetType: 'symbol',
      target: 'OrderService',
    }));
  });

  it('fails with structured error when target is missing', async () => {
    const container = createMockContainer();
    await dispatchCli(['inspect', '--format', 'json'], () => container);

    expect(process.exitCode).toBeDefined();
    expect(process.exitCode).toBeGreaterThan(0);
  });
});
