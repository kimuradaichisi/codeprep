/*
 * Copyright 2026 CodePrep Contributors
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runContextCommand } from '../../cli/commands/contextCommand';
import { runImpactCommand, runInspectCommand, runRelatedCommand } from '../../cli/commands/analysisCommands';
import { runStatusCommand } from '../../cli/commands/statusCommand';
import { createCliContainer } from '../../cli/composition';
import { createMcpContainer } from '../composition';
import { describeError } from '../toolRegistry';
import { handleDiscoverEntryPoints } from '../tools/discoverEntryPointsTool';
import { handlePrepareContext } from '../tools/prepareContextTool';
import { handleImpact, handleInspect, handleRelated } from '../tools/analysisTools';
import { handleWorkspaceStatus } from '../tools/workspaceStatusTool';

type Warned = { warnings: readonly string[] };

const TASK = 'fix OrderService total';
const UNAVAILABLE = /^RIPGREP_UNAVAILABLE: /;

describe('without ripgrep on PATH (CLI and MCP)', () => {
  let ws: string;

  beforeAll(() => {
    ws = fs.mkdtempSync(path.join(os.tmpdir(), 'codeprep-norg-'));
    fs.mkdirSync(path.join(ws, 'src'));
    fs.writeFileSync(path.join(ws, 'src', 'OrderService.ts'), 'export class OrderService {}\n');
    vi.stubEnv('PATH', path.join(ws, 'src'));
  });

  afterAll(() => {
    vi.unstubAllEnvs();
    fs.rmSync(ws, { recursive: true, force: true });
  });

  it('marks context prepare as incomplete with floor confidence', async () => {
    const cli = await runContextCommand({ task: TASK, workspace: ws, format: 'json', pack: true, quiet: true });
    const mcp = await handlePrepareContext(createMcpContainer(ws), { task: TASK });
    expect(cli.warnings).toHaveLength(1);
    expect(cli.warnings[0]).toMatch(UNAVAILABLE);
    expect(mcp.warnings).toEqual(cli.warnings);
    expect(cli.result.confidence).toMatchObject({ level: 'low', score: 10 });
    expect(mcp.confidence).toEqual(cli.result.confidence);
    expect(mcp.decision).toBe('MANUAL_SELECTION_REQUIRED');
  });

  it('applies the same rule to discover_entry_points', async () => {
    const res = await handleDiscoverEntryPoints(createMcpContainer(ws), { task: TASK });
    expect(res.warnings[0]).toMatch(UNAVAILABLE);
    expect(res.confidence.reasons).toContain('searchUnavailable');
    expect(res.suggestedPackStrategy).toBe('expanded');
  });

  it('returns the same warnings from inspect, related and impact', async () => {
    const args = { argv: ['src/OrderService.ts'], workspace: ws, quiet: true };
    const input = { target: 'src/OrderService.ts' };
    const mcp = createMcpContainer(ws);
    const cli = await Promise.all([runInspectCommand(args), runRelatedCommand(args), runImpactCommand(args)]);
    const viaMcp = await Promise.all([handleInspect(mcp, input), handleRelated(mcp, input), handleImpact(mcp, input)]);
    cli.forEach((res, i) => {
      expect((res as Warned).warnings[0]).toMatch(UNAVAILABLE);
      expect((viaMcp[i] as Warned).warnings).toEqual((res as Warned).warnings);
    });
  });

  it('reports SEARCH_UNAVAILABLE for a symbol target', async () => {
    const args = { argv: ['OrderService', '--type', 'symbol'], workspace: ws, quiet: true };
    await expect(runInspectCommand(args)).rejects.toMatchObject({ errorCode: 'SEARCH_UNAVAILABLE', exitCode: 1 });
    const error = await handleInspect(createMcpContainer(ws), { targetType: 'symbol', target: 'OrderService' })
      .catch((e: unknown) => e);
    expect(describeError(error)).toMatch(/^SEARCH_UNAVAILABLE: .*RIPGREP_UNAVAILABLE: /);
  });

  it('shows textSearch missing in status', async () => {
    const cli = await runStatusCommand({ workspace: ws, quiet: true }, createCliContainer);
    const mcp = await handleWorkspaceStatus(createMcpContainer(ws));
    expect(cli.textSearch).toBe('missing');
    expect(cli.diagnostics.join()).toContain('ripgrep');
    expect(mcp.textSearch).toBe('missing');
    expect(mcp.diagnostics).toEqual(cli.diagnostics);
  });
});
