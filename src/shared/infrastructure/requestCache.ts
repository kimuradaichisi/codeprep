/*
 * Copyright 2026 CodePrep Contributors
 */
import { AsyncLocalStorage } from 'node:async_hooks';

const requests = new AsyncLocalStorage<Map<string, Promise<unknown>>>();

/**
 * Runs one request. What is loaded with `oncePerRequest` inside is loaded once and dropped when the
 * request ends, so a long-running server sees changes to the files on its next request.
 */
export const withRequestCache = <T>(work: () => Promise<T>): Promise<T> => requests.run(new Map(), work);

/** The result of `load` for `key` in the current request. Outside a request it is loaded every time. */
export function oncePerRequest<T>(key: string, load: () => Promise<T>): Promise<T> {
  const loaded = requests.getStore();
  if (!loaded) return load();
  const known = loaded.get(key) as Promise<T> | undefined;
  if (known) return known;
  const loading = load();
  loaded.set(key, loading);
  // A failure is not kept: the next caller tries again, as without the cache.
  loading.catch(() => loaded.delete(key));
  return loading;
}
