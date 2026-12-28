import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, it } from 'vitest';
import { CODEPREP_VERSION } from '../version';

describe('CODEPREP_VERSION', () => {
  it('matches the package.json version', () => {
    const raw = readFileSync(resolve(__dirname, '../../../package.json'), 'utf-8');

    expect(CODEPREP_VERSION).toBe((JSON.parse(raw) as { version: string }).version);
  });
});
