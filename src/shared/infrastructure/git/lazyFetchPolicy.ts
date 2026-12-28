/*
 * Copyright 2026 CodePrep Contributors
 */
import { isRepositoryEntry, type ConfigEntry } from './gitConfigEntries';

// What clone, partial clone, sparse checkout, submodule setup and common tools write, none of which
// can change how or where git downloads. Anything else turns the download off; add a key only when
// that holds. core.hooksPath is here because the fixed overrides always replace it.
const HARMLESS_KEYS = [
  /^core\.(repositoryformatversion|filemode|bare|logallrefupdates|ignorecase|symlinks|precomposeunicode|autocrlf)$/,
  /^core\.(worktree|sparsecheckout|sparsecheckoutcone|hookspath)$/,
  /^extensions\.(partialclone|objectformat|worktreeconfig)$/,
  /^remote\..*\.(fetch|promisor|partialclonefilter|tagopt|gh-resolved)$/s,
  /^branch\..*\.(remote|merge|rebase|vscode-merge-base)$/s,
  /^submodule\.(.*\.url|(.*\.)?active)$/s,
  /^user\.(name|email)$/,
  /^lfs\.repositoryformatversion$/,
];
const REMOTE_URL_KEY = /^remote\..*\.url$/s;
const PROMISOR_KEY = /^remote\.(.*)\.(promisor|partialclonefilter)$/s;
// Ordinary network addresses only: no remote helpers ("name::"), local paths or file URLs.
const NETWORK_URL = /^((https?|ssh|git):\/\/[^-]|[\w.-]+@[\w.-]+:(?!:))/i;

/**
 * Whether git may download missing objects on demand (partial clone). Only when the repository's
 * configuration holds nothing but the known harmless settings and network addresses.
 */
export const allowsLazyFetch = (entries: readonly ConfigEntry[]): boolean => {
  const own = entries.filter(isRepositoryEntry);
  return own.every(isHarmlessEntry) && promisorNames(own).every(name => hasUrl(own, name));
};

const isHarmlessEntry = ({ key, value }: ConfigEntry): boolean => {
  if (REMOTE_URL_KEY.test(key)) return NETWORK_URL.test(value ?? '');
  return HARMLESS_KEYS.some(pattern => pattern.test(key));
};

// A remote without a URL in the configuration could take one from .git/remotes or use its own name.
const promisorNames = (entries: readonly ConfigEntry[]): readonly string[] =>
  entries.flatMap(({ key, value }) => {
    if (key === 'extensions.partialclone') return [value ?? ''];
    return PROMISOR_KEY.exec(key)?.[1] ?? [];
  });

const hasUrl = (entries: readonly ConfigEntry[], name: string): boolean =>
  entries.some(entry => entry.key === `remote.${name}.url`);
