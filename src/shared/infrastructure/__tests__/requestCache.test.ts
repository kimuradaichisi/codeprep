import { describe, expect, it, vi } from 'vitest';
import { oncePerRequest, withRequestCache } from '../requestCache';

const twice = <T>(load: () => Promise<T>) => Promise.all([oncePerRequest('k', load), oncePerRequest('k', load)]);

describe('oncePerRequest', () => {
  it('loads once within a request, also for callers at the same time', async () => {
    const load = vi.fn().mockResolvedValue(1);

    await expect(withRequestCache(() => twice(load))).resolves.toEqual([1, 1]);

    expect(load).toHaveBeenCalledTimes(1);
  });

  it('keeps nothing for the next request', async () => {
    const load = vi.fn().mockResolvedValueOnce('before').mockResolvedValueOnce('after');

    const first = await withRequestCache(() => oncePerRequest('k', load));
    const second = await withRequestCache(() => oncePerRequest('k', load));

    expect([first, second]).toEqual(['before', 'after']);
  });

  it('loads every time outside a request', async () => {
    const load = vi.fn().mockResolvedValue(1);

    await twice(load);

    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does not keep a failure', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('no')).mockResolvedValueOnce('yes');

    await withRequestCache(async () => {
      await expect(oncePerRequest('k', load)).rejects.toThrow('no');
      await expect(oncePerRequest('k', load)).resolves.toBe('yes');
    });
  });
});
