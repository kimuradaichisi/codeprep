/*
 * Copyright 2026 CodePrep Contributors
 */

export interface CliRetirement {
  readonly name: string;
  readonly alias?: string;
  /** When set, only this value is retired and the option itself stays. */
  readonly value?: string;
  readonly replacement: string;
}

const PREPARE_RETIREMENTS: readonly CliRetirement[] = Object.freeze([
  { name: '--intent', replacement: 'Describe the intent in the task text.' },
  { name: '--scope', replacement: 'Name the area in the task text, or pin files with --file.' },
  { name: '--scope-target', replacement: 'Name the area in the task text, or pin files with --file.' },
  { name: '--symbol', alias: '--anchor-symbol', replacement: 'Name the symbol in the task text, or use `codeprep inspect <name> --type symbol`.' },
  { name: '--strategy', replacement: 'The strategy follows the confidence; `codeprep context pack --strategy` selects one explicitly.' },
]);

const ANALYSIS_RETIREMENTS: readonly CliRetirement[] = Object.freeze([
  { name: '--format', value: 'text', replacement: 'Only json is supported; omit --format.' },
]);

const RELATED_RETIREMENTS: readonly CliRetirement[] = Object.freeze([
  ...ANALYSIS_RETIREMENTS,
  { name: '--depth', replacement: 'The traversal depth is not selectable; omit --depth.' },
]);

export const RETIRED_OPTIONS: Readonly<Record<string, readonly CliRetirement[]>> = Object.freeze({
  'context prepare': PREPARE_RETIREMENTS,
  'context pack': Object.freeze([
    { name: '--strategy', value: 'auto', replacement: 'Omit --strategy (default: standard) or use fast, standard, expanded.' },
  ]),
  inspect: ANALYSIS_RETIREMENTS,
  related: RELATED_RETIREMENTS,
  impact: ANALYSIS_RETIREMENTS,
});
