import { spawnSync } from 'node:child_process';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../../..');

function npmRun(args: string): { status: number | null; output: string } {
  const done = spawnSync(`npm run ${args}`, { cwd: ROOT, shell: true, encoding: 'utf8' });
  return { status: done.status, output: `${done.stdout}${done.stderr}` };
}

describe('#131: verify:scope without a scope name', () => {
  it.each(['verify:scope -- --scope cli', 'verify:scope'])(
    '%s runs no checks, fails and says how to name a scope',
    (args) => {
      const { status, output } = npmRun(args);
      expect(status).not.toBe(0);
      expect(output).not.toMatch(/Scope Verify \(\w+\): PASS/);
      for (const name of ['docs', 'cli', 'mcp', 'desktop', 'package']) expect(output).toContain(name);
      expect(output).toMatch(/verify:scope -- /);
    },
    600_000,
  );

  it('passes a name written after -- through to the scope check', () => {
    const { status, output } = npmRun('verify:scope -- nosuchscope');
    expect(status).not.toBe(0);
    expect(output).toContain('nosuchscope');
  }, 600_000);
});
