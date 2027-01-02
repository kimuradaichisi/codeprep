import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommandExecResult } from '../commandRunner';
import { executeFinalVerify } from '../verify';

const run = (failing?: string) => (_cmd: string, args: readonly string[]): CommandExecResult => {
  const success = args[1] !== failing;
  const stdout = success ? 'all good' : ' FAIL  a.test.ts > case\nError: boom\n';
  return { success, exitCode: success ? 0 : 1, stdout, stderr: '', durationMs: 0 };
};

describe('final verification output', () => {
  let folder = '';
  const lines: string[] = [];

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'codeprep-final-'));
    lines.length = 0;
    vi.spyOn(process, 'cwd').mockReturnValue(folder);
    vi.spyOn(console, 'log').mockImplementation((line: unknown) => void lines.push(String(line)));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(folder, { recursive: true, force: true });
  });

  it('shows why a gate failed, under that gate', () => {
    const result = executeFinalVerify('p', 'text', run('check'));

    expect(result.status).toBe('FAIL');
    expect(lines[1]).toContain('check: FAIL');
    expect(lines[2]).toContain('> case\n    Error: boom');
    expect(lines[3]).toContain('cli:verify-install: PASS');
  });

  it('prints only the gate lines when everything passes, and saves the same items', () => {
    const result = executeFinalVerify('p', 'text', run());

    expect(lines).toHaveLength(3);
    const saved = JSON.parse(readFileSync(join(folder, '.codeprep/dev-harness/p/final-verify.json'), 'utf-8'));
    expect(Object.keys(saved)).toEqual(['status', 'gates', 'testCounts', 'totalDurationMs']);
    expect(saved.status).toBe(result.status);
    expect(saved.testCounts).toBeNull();
  });

  it('saves the test counts of the check gate, not of a later gate', () => {
    const summary = (files: number, tests: string) => ` Test Files  ${files} passed (${files})\n      Tests  ${tests}\n`;
    const counted = (_cmd: string, args: readonly string[]): CommandExecResult => ({
      success: true, exitCode: 0, stderr: '', durationMs: 0,
      stdout: args[1] === 'check' ? summary(12, '\u001b[32m30 passed\u001b[39m | 2 skipped (32)') : summary(1, '1 passed (1)'),
    });

    executeFinalVerify('p', 'text', counted);

    const saved = JSON.parse(readFileSync(join(folder, '.codeprep/dev-harness/p/final-verify.json'), 'utf-8'));
    expect(saved.testCounts).toEqual({ files: 12, passed: 30, failed: 0, skipped: 2 });
  });
});
