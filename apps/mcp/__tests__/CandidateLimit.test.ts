/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { mkdtemp, rm, writeFile, mkdir } from 'fs/promises';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { createMcpContainer } from '../composition';
import { handlePrepareContext } from '../tools/prepareContextTool';
import { handleDiscoverEntryPoints } from '../tools/discoverEntryPointsTool';
import { dispatchCli } from '../../cli/dispatcher';

/** A lower candidate limit must shorten the list without making the answer look more certain. */
// Runs the real pipeline several times per test.
describe('candidate limit and confidence', { timeout: 30000 }, () => {
  let ws: string;
  const tasks = ['Fix RipgrepClient.ts', 'Fix order service'];
  const limits = [1, 3, 10];

  beforeAll(async () => {
    ws = await mkdtemp(join(tmpdir(), 'codeprep-limit-'));
    // Two equally strong matches: judged alone, the first would look like a clear winner.
    const files: Record<string, string> = {};
    for (const root of ['src', 'lib']) {
      files[`${root}/search/RipgrepClient.ts`] = "import { run } from './run';\nexport class RipgrepClient { run = run; }\n";
      files[`${root}/search/run.ts`] = 'export const run = 1;\n';
      files[`${root}/search/__tests__/RipgrepClient.test.ts`] = "import { RipgrepClient } from '../RipgrepClient';\nnew RipgrepClient();\n";
    }
    files['src/order/OrderService.ts'] = 'export class OrderService {}\n';
    for (const [rel, content] of Object.entries(files)) {
      await mkdir(dirname(join(ws, rel)), { recursive: true });
      await writeFile(join(ws, rel), content);
    }
  });

  afterAll(async () => {
    await rm(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  afterEach(() => vi.restoreAllMocks());

  const judged = (r: { confidence: { level: string; score: number }; decision: string }) =>
    [r.confidence.level, r.confidence.score, r.decision];

  async function viaCli(task: string, extra: readonly string[]) {
    const chunks: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => (chunks.push(String(chunk)), true));
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    await dispatchCli(['context', 'prepare', '--task', task, '-w', ws, ...extra]);
    vi.restoreAllMocks();
    return JSON.parse(chunks.join('')).result;
  }

  it('has a case where the runner-up decides the confidence', async () => {
    const result = await viaCli(tasks[0]!, ['--max-files', '1']);
    // Without the second, equal match the first would be a clear winner (high).
    // Both rankings put the first near the top, so the tie makes it medium and not low (#81).
    expect(result.confidence.level).toBe('medium');
  });

  it.each(tasks)('CLI --max-files: %s', async (task) => {
    const full = await viaCli(task, []);
    for (const limit of limits) {
      const result = await viaCli(task, ['--max-files', String(limit)]);
      expect(judged(result)).toEqual(judged(full));
      expect(result.candidates).toEqual(full.candidates.slice(0, limit));
    }
  });

  it.each(tasks)('MCP maxCandidates and budget.maxFiles: %s', async (task) => {
    const container = createMcpContainer(ws);
    const full = await handlePrepareContext(container, { task });
    for (const limit of limits) {
      for (const input of [{ maxCandidates: limit }, { budget: { maxFiles: limit } }]) {
        const result = await handlePrepareContext(container, { task, ...input });
        expect(judged(result)).toEqual(judged(full));
        expect(result.candidates).toEqual(full.candidates.slice(0, limit));
        const shown = result.candidates.map((c) => c.relativePath);
        expect(shown).toEqual(expect.arrayContaining([...result.autoSelectedEntryPoints]));
      }
    }
  });

  it.each(tasks)('codeprep_discover_entry_points maxCandidates: %s', async (task) => {
    const container = createMcpContainer(ws);
    const full = await handleDiscoverEntryPoints(container, { task });
    for (const limit of limits) {
      const result = await handleDiscoverEntryPoints(container, { task, maxCandidates: limit });
      expect(result.confidence).toEqual(full.confidence);
      expect(result.suggestedPackStrategy).toBe(full.suggestedPackStrategy);
      expect(result.warnings).toEqual(full.warnings);
      expect(result.candidates).toEqual(full.candidates.slice(0, limit));
    }
  });
});
