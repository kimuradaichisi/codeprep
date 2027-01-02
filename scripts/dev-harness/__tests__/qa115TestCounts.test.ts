/*
 * Independent verification of Redmine #115 (claude-qa). The names of the fields are left to DEV:
 * the counts are looked for by value in the saved file.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommandExecResult } from '../commandRunner';
import { executeFinalVerify } from '../verify';

const ESC = String.fromCharCode(27);
const color = (text: string) => `${ESC}[1m${ESC}[32m${text}${ESC}[39m${ESC}[22m`;
const summary = (files: string, tests: string) =>
  `\n ${ESC}[2m Test Files ${ESC}[22m ${files}\n ${ESC}[2m      Tests ${ESC}[22m ${tests}\n   Duration  9.99s\n`;
const PASSED = summary(`${color('41 passed')} | 2 skipped (43)`, `${color('1234 passed')} | 17 skipped (1251)`);
const FAILED = summary('3 failed | 38 passed | 2 skipped (43)', '7 failed | 1227 passed | 17 skipped (1251)');

const run = (check: string, success = true) => (_cmd: string, args: readonly string[]): CommandExecResult => {
  const isCheck = args[1] === 'check';
  const ok = !isCheck || success;
  return { success: ok, exitCode: ok ? 0 : 1, stdout: isCheck ? check : 'installed', stderr: '', durationMs: 0 };
};

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'codeprep-qa115-'));
  vi.spyOn(process, 'cwd').mockReturnValue(folder);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(folder, { recursive: true, force: true });
});

const saved = (): unknown => JSON.parse(readFileSync(join(folder, '.codeprep/dev-harness/p/final-verify.json'), 'utf-8'));
/** Every value except the durations and the text of a failure. */
const values = (node: unknown): unknown[] =>
  typeof node !== 'object' || node === null
    ? [node]
    : Object.entries(node).filter(([key]) => !/duration|details/i.test(key)).flatMap(([, child]) => values(child));

describe('#115 the counts of the tests are saved', () => {
  it('when everything passes', () => {
    const result = executeFinalVerify('p', 'text', run(PASSED));
    expect(result.status).toBe('PASS');
    expect(values(saved())).toEqual(expect.arrayContaining([43, 1234, 17]));
  });

  it('when tests fail, and the verdict stays a failure', () => {
    const result = executeFinalVerify('p', 'text', run(FAILED, false));
    expect(result.status).toBe('FAIL');
    expect(values(saved())).toEqual(expect.arrayContaining([43, 1227, 7, 17]));
  });

  it('takes the last summary, not one printed by a test', () => {
    executeFinalVerify('p', 'text', run(`      Tests  999 passed (999)\n${PASSED}`));
    expect(values(saved())).toContain(1234);
    expect(values(saved())).not.toContain(999);
  });

  it('does not write zero when there is no summary, and does not change the verdict', () => {
    const result = executeFinalVerify('p', 'text', run('all good'));
    expect(result.status).toBe('PASS');
    expect(values(saved())).not.toContain(0);
    // Something in the file says that the counts are unknown.
    expect(JSON.stringify(saved())).toMatch(/null|unavailable|unknown|not_?available/i);
  });
});
