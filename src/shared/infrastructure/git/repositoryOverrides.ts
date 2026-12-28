/*
 * Copyright 2026 CodePrep Contributors
 */
import { isRepositoryEntry, trustedValue, type ConfigEntry, type ConfigOverride } from './gitConfigEntries';

const FILTER_KEY = /^filter\.(.*)\.(clean|smudge|process|required)$/s;
const HOOK_KEY = /^hook\.(.*)\.[^.]+$/s;
// git-lfs runs these from inside the user's own LFS filter. It reads keys regardless of case.
const LFS_EXTENSION_KEY = /^lfs\.extension\..*\.(clean|smudge)$/is;
const DIFF_COMMAND_KEY = /^diff\.(external|.*\.(command|textconv))$/s;

/** True for a repository setting that names a program and therefore has to be overridden by name. */
export const isNamedCommandKey = (key: string): boolean =>
  [FILTER_KEY, HOOK_KEY, LFS_EXTENSION_KEY].some(pattern => pattern.test(key));

/** Overrides that take back every command the repository's own configuration defines by name. */
export const repositoryOverrides = (entries: readonly ConfigEntry[]): readonly ConfigOverride[] => {
  const keys = [...new Set(entries.filter(isRepositoryEntry).map(entry => entry.key))];
  return [
    ...filterOverrides(entries, keys),
    ...hookOverrides(keys),
    ...lfsExtensionOverrides(entries, keys),
  ];
};

export const hasDiffCommand = (entries: readonly ConfigEntry[]): boolean =>
  entries.some(entry => isRepositoryEntry(entry) && DIFF_COMMAND_KEY.test(entry.key));

const filterOverrides = (entries: readonly ConfigEntry[], keys: readonly string[]): readonly ConfigOverride[] => {
  const names = new Set(keys.flatMap(key => FILTER_KEY.exec(key)?.[1] ?? []));
  return [...names].flatMap(name => oneFilter(entries, keys, `filter.${name}.`));
};

// Keys the repository sets go back to the user's value, or are emptied when the user has none.
const oneFilter = (entries: readonly ConfigEntry[], keys: readonly string[], prefix: string): readonly ConfigOverride[] => {
  const replaced = new Map<string, string>(['clean', 'smudge', 'process', 'required']
    .filter(name => keys.includes(`${prefix}${name}`))
    .map(name => [name, trustedValue(entries, `${prefix}${name}`) ?? (name === 'required' ? 'false' : '')]));
  const effective = (name: string): string | undefined => replaced.get(name) ?? trustedValue(entries, `${prefix}${name}`);
  if (!canClean(effective('process'), effective('clean'))) replaced.set('required', 'false');
  return [...replaced].map(([name, value]) => [`${prefix}${name}`, value]);
};

// An empty "process" also stops git from using "clean", so a required filter would then fail.
const canClean = (process: string | undefined, clean: string | undefined): boolean =>
  process === undefined ? Boolean(clean) : process !== '';

const hookOverrides = (keys: readonly string[]): readonly ConfigOverride[] => {
  const names = new Set(keys.flatMap(key => HOOK_KEY.exec(key)?.[1] ?? []));
  return [...names].map(name => [`hook.${name}.enabled`, 'false']);
};

// "cat" passes the content through unchanged, which is the same as having no extension.
const lfsExtensionOverrides = (entries: readonly ConfigEntry[], keys: readonly string[]): readonly ConfigOverride[] =>
  keys.filter(key => LFS_EXTENSION_KEY.test(key))
    .map(key => [key, trustedValue(entries, key) ?? 'cat']);
