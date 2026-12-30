// apps/desktop/renderer/hooks/applyChangedDefaults.ts
import type { LlmSettings } from '../model/llmSettings';
import type { OutputPanelProps } from '../types';

type OutputDefaults = Pick<OutputPanelProps, 'setTokenLimit' | 'setFormat' | 'setPackMode'>;

/** Saving other settings must not overwrite the output values being worked with. */
export const applyChangedDefaults = (settings: LlmSettings, previous: LlmSettings, output: OutputDefaults): void => {
  if (settings.defaultTokenLimit !== previous.defaultTokenLimit) output.setTokenLimit(settings.defaultTokenLimit);
  if (settings.defaultFormat !== previous.defaultFormat) output.setFormat(settings.defaultFormat);
  if (settings.defaultPackMode !== previous.defaultPackMode) output.setPackMode(settings.defaultPackMode);
};
