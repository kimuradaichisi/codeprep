export type SelectionSet = Readonly<{ name: string; keys: readonly string[]; savedAt: string }>;

export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

export const SELECTION_SETS_KEY = 'codeprep:selectionSets';
export const MAX_SET_NAME_LENGTH = 80;

const isStringArray = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every(item => typeof item === 'string');

const isSelectionSet = (value: unknown): value is SelectionSet => {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.name === 'string' && typeof record.savedAt === 'string' && isStringArray(record.keys);
};

export const loadSelectionSets = (storage?: KeyValueStorage): readonly SelectionSet[] => {
  try {
    const parsed: unknown = JSON.parse((storage ?? localStorage).getItem(SELECTION_SETS_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isSelectionSet) : [];
  } catch {
    return [];
  }
};

export const persistSelectionSets = (sets: readonly SelectionSet[], storage?: KeyValueStorage): boolean => {
  try {
    (storage ?? localStorage).setItem(SELECTION_SETS_KEY, JSON.stringify(sets));
    return true;
  } catch {
    return false;
  }
};

export const normalizeSetName = (name: string): string | undefined => {
  const trimmed = name.trim().slice(0, MAX_SET_NAME_LENGTH);
  return trimmed || undefined;
};

export const upsertSelectionSet = (
  sets: readonly SelectionSet[],
  name: string,
  keys: readonly string[],
  now: Date,
): readonly SelectionSet[] => {
  const next: SelectionSet = { name, keys: [...new Set(keys)], savedAt: now.toISOString() };
  return [...sets.filter(set => set.name !== name), next].sort((a, b) => a.name.localeCompare(b.name));
};

export const removeSelectionSet = (sets: readonly SelectionSet[], name: string): readonly SelectionSet[] =>
  sets.filter(set => set.name !== name);
