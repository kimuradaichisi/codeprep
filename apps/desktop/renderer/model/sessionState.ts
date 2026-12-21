import type { ContextOutputFormat } from '../../../../src/features/repository-context/application/ports';
import { isRequestKind, type RequestKind } from '../../../../src/features/repository-context/domain/handoff/RequestTemplates';
import type { KeyValueStorage } from './selectionSets';

export type SessionSnapshot = Readonly<{
  selectedKeys: readonly string[];
  requestKind: RequestKind;
  requestText: string;
  partTokenLimit: number;
  includeZipReadme: boolean;
  format: ContextOutputFormat;
}>;

export const SESSION_STATE_KEY = 'codeprep:session';
export const MAX_SAVED_KEYS = 5000;
export const MAX_SAVED_REQUEST_LENGTH = 20000;

const FORMATS: readonly ContextOutputFormat[] = ['markdown', 'xml', 'json'];

const isFormat = (value: unknown): value is ContextOutputFormat =>
  typeof value === 'string' && FORMATS.includes(value as ContextOutputFormat);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const toKeys = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').slice(0, MAX_SAVED_KEYS) : [];

export const parseSessionSnapshot = (raw: string | null): Partial<SessionSnapshot> => {
  try {
    const value: unknown = JSON.parse(raw ?? 'null');
    if (!isRecord(value)) return {};
    const { requestKind, requestText, partTokenLimit, includeZipReadme, format } = value;
    return {
      selectedKeys: toKeys(value.selectedKeys),
      ...(typeof requestKind === 'string' && isRequestKind(requestKind) ? { requestKind } : {}),
      ...(typeof requestText === 'string' ? { requestText: requestText.slice(0, MAX_SAVED_REQUEST_LENGTH) } : {}),
      ...(typeof partTokenLimit === 'number' && Number.isFinite(partTokenLimit) ? { partTokenLimit } : {}),
      ...(typeof includeZipReadme === 'boolean' ? { includeZipReadme } : {}),
      ...(isFormat(format) ? { format } : {}),
    };
  } catch {
    return {};
  }
};

export const loadSessionSnapshot = (storage?: KeyValueStorage): Partial<SessionSnapshot> => {
  try {
    return parseSessionSnapshot((storage ?? localStorage).getItem(SESSION_STATE_KEY));
  } catch {
    return {};
  }
};

export const persistSessionSnapshot = (snapshot: SessionSnapshot, storage?: KeyValueStorage): boolean => {
  try {
    const trimmed = { ...snapshot, selectedKeys: snapshot.selectedKeys.slice(0, MAX_SAVED_KEYS), requestText: snapshot.requestText.slice(0, MAX_SAVED_REQUEST_LENGTH) };
    (storage ?? localStorage).setItem(SESSION_STATE_KEY, JSON.stringify(trimmed));
    return true;
  } catch {
    return false;
  }
};

export const keepExistingKeys = (keys: readonly string[], existing: ReadonlySet<string>): readonly string[] =>
  keys.filter(key => existing.has(key));
