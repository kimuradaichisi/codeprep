/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { dispatchCli } from '../dispatcher';
import { CANONICAL_COMMAND_CATALOG } from '../catalog/commandCatalog';
import type { RepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';

const TASK = 'Fix duplicate refund in order service';

describe('CLI input validation', { timeout: 30000 }, () => {
  let ws: string;
  let stdout: string[];
  let stderr: string[];
  const originalExitCode = process.exitCode;

  beforeAll(() => {
    ws = fs.mkdtempSync(path.join(os.tmpdir(), 'codeprep-cli-input-'));
    const files: Record<string, string> = {
      'src/order/OrderService.ts': 'export class OrderService {\n  refundOrder() {}\n}\n',
      'src/payment/RefundService.ts': 'export class RefundService {}\n',
      'src/unrelated/Zeta.ts': 'export const zeta = 1;\n',
      'node_modules/x/index.js': 'module.exports = 1;\n',
    };
    for (const [rel, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(ws, rel)), { recursive: true });
      fs.writeFileSync(path.join(ws, rel), content);
    }
  });

  afterAll(() => fs.promises.rm(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

  beforeEach(() => {
    stdout = [];
    stderr = [];
    process.exitCode = undefined;
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => (stdout.push(String(chunk)), true));
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => (stderr.push(String(chunk)), true));
  });

  afterEach(() => {
    process.exitCode = originalExitCode;
    vi.restoreAllMocks();
  });

  async function run(argv: readonly string[]): Promise<number> {
    stdout = [];
    stderr = [];
    process.exitCode = undefined;
    await dispatchCli(argv);
    return Number(process.exitCode ?? 0);
  }

  async function prepare(extra: readonly string[]) {
    expect(await run(['context', 'prepare', '--task', TASK, '-w', ws, ...extra])).toBe(0);
    return JSON.parse(stdout.join('')).result;
  }

  const paths = (result: { candidates: { relativePath: string }[] }) => result.candidates.map((c) => c.relativePath);

  it('pins --file, --anchor-file and --explicit-path as candidates', async () => {
    expect(paths(await prepare([]))).not.toContain('src/unrelated/Zeta.ts');
    for (const flag of ['--file', '--anchor-file', '--explicit-path']) {
      expect(paths(await prepare([flag, './src/unrelated/Zeta.ts']))).toContain('src/unrelated/Zeta.ts');
    }
  });

  it('limits candidates with --max-files without dropping a pinned file', async () => {
    expect(paths(await prepare([])).length).toBeGreaterThan(1);
    expect(paths(await prepare(['--max-files', '1']))).toHaveLength(1);
    expect(paths(await prepare(['--max-files=1', '--file', 'src/unrelated/Zeta.ts']))).toEqual(['src/unrelated/Zeta.ts']);
  });

  it('passes --max-files and --max-tokens to the use case', async () => {
    const execute = vi.fn().mockResolvedValue({
      candidates: [], confidence: {}, decision: {}, warnings: [],
    });
    const container = { prepareContextUseCase: { execute } } as unknown as RepositoryContextContainer;
    await dispatchCli(['--task', 't', '--max-files', '7', '--max-tokens=1234'], () => container);
    expect(execute).toHaveBeenCalledWith({ task: 't', maxCandidates: 7, tokenLimit: 1234 });
  });

  it.each([
    [['--file', 'no/such.ts'], 6],
    [['--file', '../outside.ts'], 2],
    [['--file', 'src'], 2],
    [['--file', 'node_modules/x/index.js'], 2],
    [['--file', 'src/unrelated/Zeta.ts', '--file', 'src/order/OrderService.ts', '--max-files', '1'], 2],
  ])('rejects unusable pinned files %j', async (extra, code) => {
    expect(await run(['context', 'prepare', '--task', TASK, '-w', ws, ...extra])).toBe(code);
  });

  it('applies the same file checks to context pack', async () => {
    const base = ['context', 'pack', '--task', TASK, '-w', ws, '-f'];
    expect(await run([...base, 'no/such.ts'])).toBe(6);
    expect(await run([...base, '../outside.ts'])).toBe(2);
    expect(await run([...base, 'src/order/OrderService.ts', '--token-limit', '2000', '--strategy', 'fast'])).toBe(0);
    expect(JSON.parse(stdout.join('')).manifest.budget.limit).toBe(2000);
  });

  it.each([
    [['knowledge', 'status']],
    [['some task text']],
    [['context', 'some task text']],
    [['--json', 'commands']],
    [['context', 'prepare']],
    [['context', 'prepare', '--task']],
    [['context', 'prepare', '--task=']],
    [['context', 'prepare', '--task', 't', '--task', 'u']],
    [['context', 'prepare', '--task', 't', '--task-file', 'x']],
    [['context', 'prepare', '--task-file', 'no-such-task-file']],
    [['context', 'prepare', '--task', 't', '--format', 'xml']],
    [['context', 'prepare', '--task', 't', '--max-files', '0']],
    [['context', 'prepare', '--task', 't', '--max-tokens=abc']],
    [['context', 'prepare', '--task', 't', '--max-tokens', '-1']],
    [['context', 'prepare', '--task', 't', '--pack=false']],
    [['context', 'prepare', '--task', 't', '--quiet', '--unknown']],
    [['context', 'prepare', '--task', 't', '-w', '--quiet']],
    [['context', 'pack', '--task', 't', '--file', 'a', '--token-limit', 'x']],
    [['context', 'pack', '--task', 't', '--file', 'a', '--strategy', 'auto']],
    [['context', 'pack', '--task', 't', '--file', 'a', 'extra']],
    [['inspect', 'a.ts', '--format', 'text']],
    [['inspect', 'a.ts', '--type', 'class']],
    [['inspect', 'a.ts', 'b.ts']],
    [['inspect', 'a.ts', '--target', 'b.ts']],
    [['inspect', 'a.ts', '--file', 'b.ts']],
    [['inspect', 'a.ts', '--limit', '3']],
    [['inspect', 'file', 'a.ts', '--type', 'symbol']],
    [['related', 'a.ts', '--direction', 'up']],
    [['related', 'a.ts', '--depth', '3']],
    [['related', 'a.ts', '--limit=1.5']],
    [['impact', 'a.ts', '--limit', 'abc']],
    [['impact']],
    [['status', 'extra']],
    [['status', '--format', 'yaml']],
    [['commands', '--quiet']],
  ])('exits with 2 for %j', async (argv) => {
    expect(await run(argv)).toBe(2);
    expect(stderr.join('') + stdout.join('')).toMatch(/codeprep-cli:error|"INVALID_ARGUMENTS"/);
  });

  it('reports related --depth as retired', async () => {
    for (const value of [['--depth', '1'], ['--depth=2']]) {
      expect(await run(['related', 'a.ts', ...value])).toBe(2);
      expect(stderr.join('')).toContain('--depth was retired');
    }
  });

  it('explains retirement in the structured error', async () => {
    expect(await run(['context', 'prepare', '--task', 't', '--intent', 'review', '--json'])).toBe(2);
    const payload = JSON.parse(stdout.join(''));
    expect(payload.error.code).toBe('INVALID_ARGUMENTS');
    expect(payload.error.message).toContain('--intent was retired');
  });

  it.each([
    [['status']],
    [['context', 'prepare', '--task', 't']],
    [['--task', 't']],
    [['context', 'pack', '--task', 't', '--file', 'a.ts']],
    [['inspect', 'a.ts']],
    [['related', 'a.ts']],
    [['impact', 'a.ts']],
  ])('exits with 5 when the workspace is unavailable: %j', async (argv) => {
    for (const bad of [path.join(ws, 'missing'), path.join(ws, 'src/unrelated/Zeta.ts')]) {
      expect(await run([...argv, '--workspace', bad, '--format', 'json'])).toBe(5);
      expect(JSON.parse(stdout.join('')).error.code).toBe('REPOSITORY_UNAVAILABLE');
    }
  });

  it('rejects an invalid value for every catalog option that takes a restricted value', async () => {
    for (const command of CANONICAL_COMMAND_CATALOG) {
      for (const option of command.options.filter((o) => o.choices || o.type === 'number')) {
        expect(await run([...command.path, option.name, 'bogus'])).toBe(2);
      }
    }
  });

  it('accepts aliases, the = form and --target', async () => {
    expect(await run(['inspect', '--target=src/unrelated/Zeta.ts', `-w=${ws}`, '--quiet'])).toBe(0);
    expect(await run(['inspect', '-t', 'src/unrelated/Zeta.ts', '--workspace', ws])).toBe(0);
    const output = path.join(ws, 'out.json');
    expect(await run(['status', '-w', ws, '-o', output])).toBe(0);
    expect(fs.existsSync(output)).toBe(true);
    fs.rmSync(output);
  });

  it('takes the text as the task when npm swallowed --task (PowerShell)', async () => {
    vi.stubEnv('npm_config_task', 'true');
    try {
      expect(await run(['swallowed task text', '-w', ws])).toBe(0);
      expect(JSON.parse(stdout.join('')).task).toBe('swallowed task text');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('shows help and version wherever the flag is', async () => {
    expect(await run(['context', 'prepare', '--unknown', '-h'])).toBe(0);
    expect(stdout.join('')).toContain('Usage: codeprep context prepare');
    expect(await run(['status', '-v'])).toBe(0);
    expect(stdout.join('')).toContain('codeprep ');
  });
});
