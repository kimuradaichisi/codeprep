/*
 * Copyright 2026 CodePrep Contributors
 */
export type ConfigEntry = Readonly<{ scope: string; key: string; value?: string }>;

/** A list of settings to force, as [name, value] pairs. */
export type ConfigOverride = readonly [key: string, value: string];

/** Parses `git config --list -z --show-scope`: NUL separated scope and "key LF value" fields. */
export const parseConfigList = (output: string): readonly ConfigEntry[] => {
  const fields = output.split('\0');
  const entries: ConfigEntry[] = [];
  for (let index = 0; index + 1 < fields.length; index += 2) {
    entries.push(toEntry(fields[index], fields[index + 1]));
  }
  return entries;
};

const toEntry = (scope: string, field: string): ConfigEntry => {
  const end = field.indexOf('\n');
  if (end < 0) return { scope, key: field };
  return { scope, key: field.slice(0, end), value: field.slice(end + 1) };
};

// Settings that come with the analyzed repository. Everything else belongs to the user.
export const isRepositoryEntry = (entry: ConfigEntry): boolean =>
  entry.scope === 'local' || entry.scope === 'worktree';

/** The value the user's own configuration gives a key, ignoring the analyzed repository. */
export const trustedValue = (entries: readonly ConfigEntry[], key: string): string | undefined => {
  const entry = entries.filter(item => !isRepositoryEntry(item) && item.key === key).at(-1);
  if (!entry) return undefined;
  return usableText(entry.value ?? 'true');
};

// Bytes that are not UTF-8 cannot be handed back to git unchanged.
export const isUndecodable = (text: string): boolean => text.includes('\uFFFD');

const usableText = (value: string): string | undefined => (isUndecodable(value) ? undefined : value);
