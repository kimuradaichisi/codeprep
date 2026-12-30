import { describe, expect, it } from 'vitest';
import { patternExclusion } from '../projectExclusion';
import { isSensitivePath } from '../sensitivePath';

const EXCLUDED = [
  '.env', '.ENV', '.env.local', '.env.production', '.env.development', '.env.test', '.env.staging',
  '.env.production.local', 'sub/.Env.Staging', '.env.example.local', '.env.sample.bak', '.env.examples',
  'server.pem', 'sub/private.key', 'cert.p12', 'cert.pfx', 'store.jks', 'app.KEYSTORE', 'id_rsa',
  'id_ecdsa', '.ssh/id_ed25519', 'x.key/.env.example',
];
const KEPT = ['.env.example', '.env.sample', '.env.template', 'sub/.ENV.Example', '.envrc', 'app.env', 'src/env.ts'];

describe('sensitive names', () => {
  it.each(EXCLUDED)('leaves out %s', (path) => {
    expect([isSensitivePath(path), patternExclusion()(path)]).toEqual([true, true]);
  });

  it.each(KEPT)('keeps %s', (path) => {
    expect([isSensitivePath(path), patternExclusion()(path)]).toEqual([false, false]);
  });

  it('keeps no sample inside an excluded folder', () => {
    expect(patternExclusion()('node_modules/x/.env.example')).toBe(true);
  });
});
