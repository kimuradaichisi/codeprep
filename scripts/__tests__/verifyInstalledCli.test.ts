import { existsSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runInstalledCliVerification } from '../verify-installed-cli';

const commands: string[] = [];
let failing = '';

vi.mock('node:child_process', () => ({
  execSync: (command: string) => {
    commands.push(command);
    if (command.startsWith(failing)) throw new Error(`Command failed: ${command}`);
    return '';
  },
}));

const destinationOf = (command: string): string => /--pack-destination "([^"]+)"/.exec(command)?.[1] ?? '';

describe('installed CLI verification', () => {
  beforeEach(() => {
    commands.length = 0;
  });

  it('builds the CLI first and stops when the build fails', () => {
    failing = 'npm run cli:build';

    expect(() => runInstalledCliVerification()).toThrow('CLI build failed: Command failed: npm run cli:build');
    expect(commands).toEqual(['npm run cli:build']);
  });

  it('packs outside the working folder and removes that folder after a failure', () => {
    failing = 'npm pack';

    expect(() => runInstalledCliVerification()).toThrow('Command failed: npm pack');
    const destination = destinationOf(commands[1] ?? '');
    expect(destination).toContain('codeprep-verify-install-');
    expect(existsSync(destination)).toBe(false);
  });
});
