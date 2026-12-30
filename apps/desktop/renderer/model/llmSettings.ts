import type { ContextOutputFormat } from '../../../../src/features/repository-context/application/ports';
import { isPackMode, type PackMode } from '../../../../src/features/repository-context/domain/context-pack/PackMode';

export type LlmSettings = Readonly<{
  embeddingEndpoint: string;
  embeddingModel: string;
  embeddingDimensions: number;
  defaultTokenLimit: number;
  defaultPackMode: PackMode;
  defaultFormat: ContextOutputFormat;
}>;

export const DEFAULT_LLM_SETTINGS: LlmSettings = Object.freeze({
  embeddingEndpoint: 'http://localhost:11434',
  embeddingModel: 'nomic-embed-text',
  embeddingDimensions: 768,
  defaultTokenLimit: 40000,
  defaultPackMode: 'full' as PackMode,
  defaultFormat: 'markdown' as ContextOutputFormat,
});

const STORAGE_KEY = 'codeprep_llm_settings';

export function loadLlmSettings(): LlmSettings {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_LLM_SETTINGS;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_LLM_SETTINGS;
    return mergeLlmSettings(JSON.parse(raw) as Partial<LlmSettings>);
  } catch {
    return DEFAULT_LLM_SETTINGS;
  }
}

// Saved settings may hold a mode that no longer exists (e.g. diffOnly).
const toPackMode = (value: unknown): PackMode =>
  typeof value === 'string' && isPackMode(value) ? value : DEFAULT_LLM_SETTINGS.defaultPackMode;

// The output request rejects a limit that is not a positive number (a cleared input reads as 0).
export const isValidTokenLimit = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const toTokenLimit = (value: unknown): number =>
  isValidTokenLimit(value) ? value : DEFAULT_LLM_SETTINGS.defaultTokenLimit;

const toFormat = (value: unknown): ContextOutputFormat =>
  value === 'markdown' || value === 'xml' || value === 'json' ? value : DEFAULT_LLM_SETTINGS.defaultFormat;

function mergeLlmSettings(p: Partial<LlmSettings>): LlmSettings {
  return {
    embeddingEndpoint: p.embeddingEndpoint ?? DEFAULT_LLM_SETTINGS.embeddingEndpoint,
    embeddingModel: p.embeddingModel ?? DEFAULT_LLM_SETTINGS.embeddingModel,
    embeddingDimensions: p.embeddingDimensions ?? DEFAULT_LLM_SETTINGS.embeddingDimensions,
    defaultTokenLimit: toTokenLimit(p.defaultTokenLimit),
    defaultPackMode: toPackMode(p.defaultPackMode),
    defaultFormat: toFormat(p.defaultFormat),
  };
}

export function saveLlmSettings(settings: LlmSettings): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    }
  } catch {
    // Ignore storage errors
  }
}

export async function testEmbeddingConnection(endpoint: string): Promise<boolean> {
  try {
    const url = endpoint.replace(/\/+$/, '');
    const res = await fetch(`${url}/api/version`, { method: 'GET' });
    return res.ok;
  } catch {
    return false;
  }
}
