/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect, vi } from 'vitest';
import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import type { McpContextContainer } from '../composition';
import { ALL_TOOLS, registerTools } from '../toolRegistry';

type Args = Record<string, unknown>;
type CallResult = { isError?: boolean; content: { text: string }[] };

const candidate = { projectId: 'p', relativePath: 'src/a.ts', score: 80, reasons: ['filenameMatch'], matchedTerms: ['a'] };

function mockContainer() {
  const ok = () => vi.fn().mockResolvedValue({ ok: true });
  return {
    project: { id: 'p', name: 'P', rootPath: process.cwd() },
    discoverUseCase: { execute: vi.fn().mockResolvedValue({ candidates: [candidate], warnings: [], terms: [] }) },
    enrichUseCase: { execute: vi.fn().mockResolvedValue([{ candidate, evidence: [], supportScore: 0 }]) },
    buildContextUseCase: { execute: vi.fn().mockResolvedValue({ manifest: { entries: [], budget: {} }, warnings: [] }) },
    prepareContextUseCase: {
      execute: vi.fn().mockResolvedValue({ task: 't', candidates: [], confidence: { level: 'low' }, decision: {}, warnings: [] }),
    },
    formatter: { format: vi.fn().mockReturnValue('') },
    fileContentPort: { canRead: vi.fn(), read: vi.fn() },
    checkStatus: ok(),
    inspectUseCase: { execute: ok() },
    relatedUseCase: { execute: ok() },
    impactUseCase: { execute: ok() },
  };
}

/** Calls a tool the way a client does: through the registered request handler. */
function connect() {
  const container = mockContainer();
  const handlers: ((request: unknown) => Promise<CallResult>)[] = [];
  const server = { setRequestHandler: (_: unknown, handler: (request: unknown) => Promise<CallResult>) => handlers.push(handler) };
  registerTools(server as unknown as Server, container as unknown as McpContextContainer);
  const call = (name: string, args?: Args) => handlers[1]!({ params: { name: `codeprep_${name}`, arguments: args } });
  return { container, call };
}

const useCaseCalls = (c: ReturnType<typeof mockContainer>) =>
  [c.discoverUseCase, c.enrichUseCase, c.buildContextUseCase, c.prepareContextUseCase, c.inspectUseCase, c.relatedUseCase, c.impactUseCase]
    .reduce((sum, u) => sum + u.execute.mock.calls.length, c.checkStatus.mock.calls.length);

const t = { task: 't' };
const pack = { task: 't', selectedEntryPoints: ['src/a.ts'] };
const target = { target: 'src/a.ts' };

/** [tool, arguments, what the message must name] */
const invalid: readonly (readonly [string, Args, string])[] = [
  ['workspace_status', { verbose: true }, 'Unknown field "verbose". This tool takes no input.'],

  ['discover_entry_points', {}, 'Field "task" is required (a non-empty string)'],
  ['discover_entry_points', { task: ' ' }, '"task" must be a non-empty string'],
  ['discover_entry_points', { task: 1 }, '"task" must be a non-empty string'],
  ['discover_entry_points', { ...t, limit: 3 }, 'Accepted fields: task, maxCandidates, enrichTopN.'],
  ['discover_entry_points', { ...t, _meta: {} }, 'Unknown field "_meta"'],
  ...[0, 51, 1.5, -1, NaN, Infinity, '3', null].map((v) =>
    ['discover_entry_points', { ...t, maxCandidates: v }, '"maxCandidates" must be an integer between 1 and 50'] as const),
  ...[0, 21, 2.5].map((v) =>
    ['discover_entry_points', { ...t, enrichTopN: v }, '"enrichTopN" must be an integer between 1 and 20'] as const),

  ['build_context_pack', { selectedEntryPoints: ['src/a.ts'] }, 'Field "task" is required'],
  ['build_context_pack', t, 'Field "selectedEntryPoints" is required (a non-empty array)'],
  ['build_context_pack', { ...t, selectedEntryPoints: [] }, '"selectedEntryPoints" must be a non-empty array'],
  ['build_context_pack', { ...t, selectedEntryPoints: 'src/a.ts' }, '"selectedEntryPoints" must be a non-empty array'],
  ['build_context_pack', { ...t, selectedEntryPoints: [1] }, '"selectedEntryPoints[0]" must be a non-empty string'],
  ['build_context_pack', { ...pack, strategy: 'quick' }, '"strategy" must be one of: auto, fast, standard, expanded'],
  ['build_context_pack', { ...pack, tokenLimit: 999 }, '"tokenLimit" must be an integer of 1000 or more'],
  ['build_context_pack', { ...pack, tokenLimit: '40000' }, '"tokenLimit" must be an integer of 1000 or more'],
  ['build_context_pack', { ...pack, maxTokens: 2000 }, 'Unknown field "maxTokens"'],

  ['prepare_context', {}, 'Field "task" (or "goal") is required'],
  ['prepare_context', { task: 't', goal: 't' }, '"goal" and "task" cannot be given together'],
  ['prepare_context', { task: 't', goal: '' }, '"goal" must be a non-empty string'],
  ['prepare_context', { ...t, intent: 'review' }, 'Input "intent" was retired'],
  ['prepare_context', { ...t, scope: {} }, 'Input "scope" was retired'],
  ['prepare_context', { ...t, strategy: 'fast' }, 'Input "strategy" was retired'],
  ['prepare_context', { ...t, anchors: [{ kind: 'symbol', name: 'x' }] }, 'Only file anchors'],
  ['prepare_context', { ...t, anchors: 'src/a.ts' }, '"anchors" must be an array'],
  ['prepare_context', { ...t, anchors: [{ kind: 'file', path: 'a', line: 1 }] }, 'Unknown field "anchors[0].line"'],
  ['prepare_context', { ...t, explicitPaths: 'src/a.ts' }, '"explicitPaths" must be an array'],
  ['prepare_context', { ...t, explicitPaths: [''] }, '"explicitPaths[0]" must be a non-empty string'],
  ['prepare_context', { ...t, explicitPaths: [1] }, '"explicitPaths[0]" must be a non-empty string'],
  ['prepare_context', { ...t, budget: 5 }, '"budget" must be an object'],
  ['prepare_context', { ...t, budget: { tokenLimit: 1000 } }, 'Accepted fields in "budget": maxFiles, maxTokens.'],
  ['prepare_context', { ...t, budget: { maxFiles: 51 } }, '"budget.maxFiles" must be an integer between 1 and 50'],
  ['prepare_context', { ...t, budget: { maxTokens: 499 } }, '"budget.maxTokens" must be an integer of 500 or more'],
  ['prepare_context', { ...t, maxCandidates: 0 }, '"maxCandidates" must be an integer between 1 and 50'],
  ['prepare_context', { ...t, enrichTopN: 0 }, '"enrichTopN" must be an integer of 1 or more'],
  ['prepare_context', { ...t, tokenLimit: 999 }, '"tokenLimit" must be an integer of 1000 or more'],

  ...['inspect', 'related', 'impact'].flatMap((tool) => [
    [tool, {}, 'Field "target" is required'] as const,
    [tool, { target: '' }, '"target" must be a non-empty string'] as const,
    [tool, { ...target, targetType: 'dir' }, '"targetType" must be one of: file, symbol'] as const,
    [tool, { ...target, file: 'src/a.ts' }, '"file" is accepted only when "targetType" is "symbol"'] as const,
    [tool, { ...target, targetType: 'file', file: 'src/a.ts' }, '"file" is accepted only when'] as const,
    [tool, { ...target, targetType: 'symbol', file: '' }, '"file" must be a non-empty string'] as const,
    [tool, { ...target, workspace: '.' }, 'Unknown field "workspace"'] as const,
  ]),
  ['inspect', { ...target, limit: 5 }, 'Input "limit" was retired'],
  ['related', { ...target, depth: 1 }, 'Input "depth" was retired'],
  ['related', { ...target, direction: 'up' }, '"direction" must be one of: both, outgoing, incoming'],
  ...[0, -1, 1.5, '5'].map((v) => ['related', { ...target, limit: v }, '"limit" must be an integer of 1 or more'] as const),
  ['impact', { ...target, limit: 0 }, '"limit" must be an integer of 1 or more'],
  ['impact', { ...target, direction: 'both' }, 'Unknown field "direction"'],
];

describe('MCP input validation', () => {
  it.each(invalid)('%s rejects %j', async (tool, args, message) => {
    const { container, call } = connect();
    const res = await call(tool, args);
    expect(res.isError).toBe(true);
    expect(res.content[0]!.text).toMatch(/^Error: /);
    expect(res.content[0]!.text).toContain(message);
    expect(useCaseCalls(container)).toBe(0);
  });

  it.each(ALL_TOOLS.map((tool) => tool.name))('%s rejects an unknown field', async (name) => {
    const res = await connect().call(name.replace('codeprep_', ''), { nope: 1 });
    expect(res.content[0]!.text).toContain('Unknown field "nope"');
  });

  it('treats omitted arguments as an empty object', async () => {
    const { call } = connect();
    expect((await call('workspace_status')).isError).toBeUndefined();
    expect((await call('inspect')).content[0]!.text).toContain('Field "target" is required');
  });
});

describe('MCP accepted input reaches the use case', () => {
  async function received(tool: string, args: Args, useCase: 'discover' | 'enrich' | 'buildContext' | 'prepareContext' | 'related' | 'impact' | 'inspect') {
    const { container, call } = connect();
    const res = await call(tool, args);
    expect(res.content[0]!.text).not.toMatch(/^Error/);
    return vi.mocked(container[`${useCase}UseCase`].execute).mock.calls[0]![0];
  }

  it('codeprep_discover_entry_points', async () => {
    const args = { task: ' t ', maxCandidates: 50, enrichTopN: 20 };
    expect(await received('discover_entry_points', args, 'discover')).toMatchObject({ task: 't', maxCandidates: 50 });
    expect(await received('discover_entry_points', args, 'enrich')).toMatchObject({ options: { enrichTopN: 20 } });
    expect(await received('discover_entry_points', { ...t, maxCandidates: 1 }, 'discover')).toMatchObject({ maxCandidates: 10 });
  });

  it('codeprep_build_context_pack', async () => {
    const got = await received('build_context_pack', { ...pack, tokenLimit: 1000, strategy: 'expanded' }, 'buildContext');
    expect(got).toMatchObject({ tokenLimit: 1000, strategy: 'expanded', taskContext: { task: 't', entryPoints: ['src/a.ts'] } });
    expect(await received('build_context_pack', pack, 'buildContext')).toMatchObject({ tokenLimit: 40000 });
  });

  it('codeprep_prepare_context', async () => {
    const args = { goal: 'g', maxCandidates: 1, enrichTopN: 99, tokenLimit: 1000 };
    expect(await received('prepare_context', args, 'prepareContext')).toEqual({ task: 'g', maxCandidates: 1, enrichTopN: 99, tokenLimit: 1000 });
    const budget = { task: 't', budget: { maxFiles: 50, maxTokens: 500 } };
    expect(await received('prepare_context', budget, 'prepareContext')).toMatchObject({ maxCandidates: 50, tokenLimit: 500 });
  });

  it('analysis tools', async () => {
    const qualified = { targetType: 'symbol', target: 'A', file: 'src/a.ts' };
    expect(await received('inspect', qualified, 'inspect')).toMatchObject(qualified);
    const related = { ...qualified, direction: 'incoming', limit: 1 };
    expect(await received('related', related, 'related')).toMatchObject(related);
    expect(await received('impact', { ...target, limit: 1000 }, 'impact')).toMatchObject({ targetType: 'file', limit: 1000 });
  });
});

describe('MCP input schemas', () => {
  const checked = ['type', 'description', 'default', 'properties', 'required', 'additionalProperties', 'items', 'minItems', 'enum', 'pattern', 'minimum', 'maximum'];

  function assertChecked(schema: Args): void {
    expect(checked).toEqual(expect.arrayContaining(Object.keys(schema)));
    expect(['object', 'array', 'string', 'integer']).toContain(schema.type);
    if (schema.type === 'object') expect(schema.additionalProperties).toBe(false);
    Object.values((schema.properties ?? {}) as Record<string, Args>).forEach(assertChecked);
    if (schema.items) assertChecked(schema.items as Args);
  }

  it.each(ALL_TOOLS.map((tool) => [tool.name, tool.inputSchema] as const))('%s uses only keywords that are checked', (_, schema) => {
    assertChecked(schema as unknown as Args);
  });
});
