import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnProcess, type ProcessOutput } from '../../process/spawnProcess';
import { runGit } from '../safeGit';

vi.mock('../../process/spawnProcess', () => ({ spawnProcess: vi.fn() }));
vi.mock('../../process/resolveExecutable', () => ({ resolveExecutable: () => '/usr/bin/git' }));

const spawned = vi.mocked(spawnProcess);
// What every git process must receive as arguments, so that releases before Git 2.31 apply it too.
const FIXED = [
  'core.fsmonitor=',
  'core.hooksPath=/usr/bin/git/no-hooks',
  'hook.post-index-change.enabled=false',
  'hook.reference-transaction.enabled=false',
  'hook.pre-auto-gc.enabled=false',
  'log.showSignature=false',
  'maintenance.auto=false',
  'gc.auto=0',
].flatMap(setting => ['-c', setting]);
const requested = (call: (typeof spawned.mock.calls)[number]) => call[1].slice(FIXED.length);
const output = (exitCode: number, stdout = ''): ProcessOutput => ({ stdout, stderr: '', exitCode });
const partialClone = 'command\0codeprep.guard\n1\0'
  + 'local\0remote.origin.url\nhttps://example.invalid/r.git\0local\0remote.origin.promisor\ntrue\0';

// The history command fails while downloads are off, as git does when an object is missing.
const answerAsPartialClone = () => spawned.mockImplementation(async (_file, args, options) => {
  if (args.includes('config')) return output(0, partialClone);
  return output(options.env?.GIT_NO_LAZY_FETCH ? 128 : 0, 'a.ts\n');
});

afterEach(() => vi.clearAllMocks());

describe('runGit', () => {
  it('reads history without an inspection when everything is present', async () => {
    spawned.mockResolvedValue(output(0, 'a.ts\n'));
    await runGit(['log', '--name-only'], '/repo');
    expect(spawned).toHaveBeenCalledTimes(1);
    expect(spawned.mock.calls[0][1]).toEqual([...FIXED, 'log', '--no-ext-diff', '--no-textconv', '--name-only']);
    expect(spawned.mock.calls[0][2].env).toMatchObject({ GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none' });
  });

  it('lets an ordinary partial clone download what history needs', async () => {
    answerAsPartialClone();
    await expect(runGit(['show', 'HEAD'], '/repo')).resolves.toMatchObject({ exitCode: 0 });
    expect(spawned.mock.calls.map(call => call[1].includes('config'))).toEqual([false, true, false]);
  });

  it.each([
    ['ls-files'], ['rev-parse', 'HEAD'], ['merge-base', 'HEAD', 'main'], ['--version'],
    ['log'], ['show', 'HEAD'], ['status'], ['diff'],
  ])('passes the fixed settings as arguments to every process of git %s', async (...args) => {
    // History fails once, so that its inspection and second attempt are covered too.
    spawned.mockImplementation(async (_file, spawnedArgs, options) => {
      if (spawnedArgs.includes('config')) return output(0, partialClone);
      if (spawnedArgs.includes('--show-toplevel')) return output(0, '/repo\n');
      return output(options.env?.GIT_NO_LAZY_FETCH && ['log', 'show'].includes(args[0]) ? 128 : 0);
    });
    await runGit(args, '/repo');
    expect(spawned).toHaveBeenCalled();
    spawned.mock.calls.forEach(call => expect(call[1].slice(0, FIXED.length)).toEqual(FIXED));
    // The guard travels only by environment, where it proves that git reads the variables.
    expect(spawned.mock.calls.flatMap(call => call[1]).join(' ')).not.toContain('codeprep.guard');
  });

  it.each(['status', 'diff', 'a-command-added-later'])('inspects before running %s', async subcommand => {
    spawned.mockImplementation(async (_file, args) => (args.includes('config') ? output(128) : output(0)));
    await expect(runGit([subcommand], '/repo')).resolves.toMatchObject({ exitCode: 128 });
    expect(spawned).toHaveBeenCalledTimes(1);
    expect(requested(spawned.mock.calls[0])).toContain('config');
  });
});
