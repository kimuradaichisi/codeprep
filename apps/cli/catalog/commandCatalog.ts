/*
 * Copyright 2026 CodePrep Contributors
 */
import type { CliCommandSpec, CliExitCodeSpec, CliOptionSpec, CliOutputFormat } from './cliSpec';
import { CLI_EXIT_CODES } from '../errors/cliError';
import { TASK_KEYWORD_GUIDANCE } from '../../../src/features/repository-context/application/contract/taskGuidance';

export const TEXT_JSON_FORMATS: readonly CliOutputFormat[] = Object.freeze(['text', 'json']);
export const JSON_TEXT_FORMATS: readonly CliOutputFormat[] = Object.freeze(['json', 'text']);
export const JSON_MARKDOWN_FORMATS: readonly CliOutputFormat[] = Object.freeze(['json', 'markdown']);

export const JSON_ONLY_FORMATS: readonly CliOutputFormat[] = Object.freeze(['json']);

/** Options accepted by every command. */
export const GLOBAL_OPTIONS: readonly CliOptionSpec[] = Object.freeze([
  { name: '--help', alias: '-h', type: 'boolean', description: 'Show help information.' },
  { name: '--version', alias: '-v', type: 'boolean', description: 'Show version number.' },
  { name: '--json', type: 'boolean', description: 'Report errors as structured JSON on stdout.' },
]);

export const COMMON_EXIT_CODES: readonly CliExitCodeSpec[] = Object.freeze([
  { code: CLI_EXIT_CODES.SUCCESS, meaning: 'SUCCESS', description: 'Command executed successfully.' },
  { code: CLI_EXIT_CODES.UNEXPECTED_FAILURE, meaning: 'UNEXPECTED_FAILURE', description: 'Internal runtime error or unhandled exception.' },
  { code: CLI_EXIT_CODES.INVALID_ARGUMENTS, meaning: 'INVALID_ARGUMENTS', description: 'Missing required options or invalid argument values.' },
  { code: CLI_EXIT_CODES.REPOSITORY_UNAVAILABLE, meaning: 'REPOSITORY_UNAVAILABLE', description: 'Target workspace directory not found or unreadable.' },
]);

export const CONTEXT_EXIT_CODES: readonly CliExitCodeSpec[] = Object.freeze([
  ...COMMON_EXIT_CODES,
  { code: CLI_EXIT_CODES.ENTITY_NOT_FOUND, meaning: 'ENTITY_NOT_FOUND', description: 'Specified file or symbol anchor could not be located.' },
]);

const COMMANDS_OPTIONS: readonly CliOptionSpec[] = Object.freeze([
  { name: '--json', type: 'boolean', description: 'Output machine-readable catalog as structured JSON (alias for --format json).' },
  { name: '--format', type: 'string', description: 'Output format (json, text).', choices: ['json', 'text'], defaultValue: 'text' },
]);

export const COMMANDS_COMMAND_SPEC: CliCommandSpec = Object.freeze({
  name: 'commands',
  path: Object.freeze(['commands']),
  summary: 'List all available CodePrep CLI commands and their canonical metadata.',
  description: 'Self-discovery interface for AI agents and human operators. Can output formatted terminal table or structured JSON.',
  category: 'system',
  options: COMMANDS_OPTIONS,
  outputFormats: TEXT_JSON_FORMATS,
  defaultFormat: 'text',
  exitCodes: COMMON_EXIT_CODES,
  examples: Object.freeze([
    { description: 'Discover all commands as JSON for automated agent planning', command: 'codeprep commands --json' },
    { description: 'View human-readable command list', command: 'codeprep commands' },
  ]),
});

const STATUS_OPTIONS: readonly CliOptionSpec[] = Object.freeze([
  { name: '--workspace', alias: '-w', type: 'string', description: 'Target workspace root directory (default: current directory).' },
  { name: '--format', type: 'string', description: 'Output format (json, text).', choices: ['json', 'text'], defaultValue: 'json' },
  { name: '--output', alias: '-o', type: 'string', description: 'File path to save the output.' },
  { name: '--quiet', type: 'boolean', description: 'Suppress non-essential progress output on stderr.' },
]);

export const STATUS_COMMAND_SPEC: CliCommandSpec = Object.freeze({
  name: 'status',
  path: Object.freeze(['status']),
  summary: 'Inspect workspace binding, repository scan, knowledge index, and semantic index state.',
  description: 'Validates repository accessibility and reports readiness of structural/semantic knowledge stores. Parity with MCP codeprep_workspace_status.',
  category: 'repository',
  options: STATUS_OPTIONS,
  outputFormats: JSON_TEXT_FORMATS,
  defaultFormat: 'json',
  exitCodes: COMMON_EXIT_CODES,
  examples: Object.freeze([
    { description: 'Check workspace readiness as JSON', command: 'codeprep status' },
    { description: 'Check workspace readiness as plain text', command: 'codeprep status --format text' },
  ]),
  mcpEquivalent: 'codeprep_workspace_status',
  sharedUseCase: 'checkMcpStatus',
});

const CONTEXT_PREPARE_OPTIONS: readonly CliOptionSpec[] = Object.freeze([
  { name: 'task', type: 'string', description: 'Task text as a positional argument (`context prepare` only; same as --task).' },
  { name: '--task', type: 'string', verbatim: true, description: `Task or bug description (required unless --task-file or --stdin is used). ${TASK_KEYWORD_GUIDANCE}` },
  { name: '--task-file', type: 'string', description: 'Path to a file containing the task description.' },
  { name: '--goal', type: 'string', verbatim: true, description: 'Explicit goal description (synonym for --task).' },
  { name: '--stdin', type: 'boolean', description: 'Read task description from standard input.' },
  { name: '--format', type: 'string', description: 'Output format (json, markdown).', choices: ['json', 'markdown'], defaultValue: 'json' },
  { name: '--pack', type: 'boolean', description: 'Include packed file contents alongside candidate metadata.' },
  { name: '--file', alias: '--anchor-file', type: 'string', repeatable: true, description: 'Workspace-relative file to pin as a candidate (can be specified multiple times).' },
  { name: '--explicit-path', type: 'string', repeatable: true, description: 'Synonym for --file.' },
  { name: '--max-files', type: 'number', description: 'Maximum number of candidate files to return.', defaultValue: 10 },
  { name: '--max-tokens', type: 'number', description: 'Limit on the estimated tokens of the context pack (used with --pack). Files other than the entry points are left out from the lowest priority to fit it.', defaultValue: 40000 },
  { name: '--workspace', alias: '-w', type: 'string', description: 'Target workspace root directory.' },
  { name: '--output', alias: '-o', type: 'string', description: 'Write output directly to file path.' },
  { name: '--quiet', type: 'boolean', description: 'Suppress non-essential progress output on stderr.' },
]);

export const CONTEXT_PREPARE_COMMAND_SPEC: CliCommandSpec = Object.freeze({
  name: 'context prepare',
  path: Object.freeze(['context', 'prepare']),
  summary: 'Prepare task-oriented context (candidate entry points and optional context pack).',
  description: 'Primary agent context entry point. Analyzes task goals, scores relevant repository files, and generates structured context.',
  category: 'context',
  options: CONTEXT_PREPARE_OPTIONS,
  outputFormats: JSON_MARKDOWN_FORMATS,
  defaultFormat: 'json',
  exitCodes: CONTEXT_EXIT_CODES,
  examples: Object.freeze([
    { description: 'Prepare context for a change task in JSON', command: 'codeprep context prepare --task "Fix payment retry policy"' },
    { description: 'Prepare context via pipeline from stdin', command: 'echo "Add validation to user auth" | codeprep context prepare --stdin' },
  ]),
  legacyAliases: Object.freeze([Object.freeze(['context'])]),
  mcpEquivalent: 'codeprep_prepare_context',
  sharedUseCase: 'PrepareTaskContextUseCase',
});

const CONTEXT_PACK_OPTIONS: readonly CliOptionSpec[] = Object.freeze([
  { name: '--task', type: 'string', required: true, verbatim: true, description: 'Task or bug description.' },
  { name: '--file', alias: '-f', type: 'string', required: true, repeatable: true, description: 'Relative path of file to pack (can be specified multiple times).' },
  { name: '--token-limit', type: 'number', description: 'Limit on the estimated tokens of the pack content (default: 40000). Files other than --file are left out from the lowest priority to fit it.' },
  { name: '--strategy', type: 'string', description: 'Packaging strategy (fast, standard, expanded).', choices: ['fast', 'standard', 'expanded'], defaultValue: 'standard' },
  { name: '--format', type: 'string', description: 'Output format (json, markdown).', choices: ['json', 'markdown'], defaultValue: 'json' },
  { name: '--workspace', alias: '-w', type: 'string', description: 'Target workspace root directory.' },
  { name: '--output', alias: '-o', type: 'string', description: 'Write output directly to file path.' },
  { name: '--quiet', type: 'boolean', description: 'Suppress non-essential progress output on stderr.' },
]);

export const CONTEXT_PACK_COMMAND_SPEC: CliCommandSpec = Object.freeze({
  name: 'context pack',
  path: Object.freeze(['context', 'pack']),
  summary: 'Build a bounded task context pack for specified file entry points.',
  description: 'Packages specified files with dependencies and budgets into a structured context bundle. Parity with MCP codeprep_build_context_pack.',
  category: 'context',
  options: CONTEXT_PACK_OPTIONS,
  outputFormats: JSON_MARKDOWN_FORMATS,
  defaultFormat: 'json',
  exitCodes: CONTEXT_EXIT_CODES,
  examples: Object.freeze([
    { description: 'Build context pack for explicit files', command: 'codeprep context pack --task "Refactor checkout" --file src/checkout.ts' },
  ]),
  mcpEquivalent: 'codeprep_build_context_pack',
  sharedUseCase: 'BuildTaskContextUseCase',
});

const ANALYSIS_COMMON_OPTIONS: readonly CliOptionSpec[] = Object.freeze([
  { name: '--file', type: 'string', description: 'Declaring file path (only with --type symbol).' },
  { name: '--workspace', alias: '-w', type: 'string', description: 'Target workspace root directory.' },
  { name: '--format', type: 'string', description: 'Output format (json).', choices: ['json'], defaultValue: 'json' },
  { name: '--target', alias: '-t', type: 'string', description: 'Target file path or symbol name (same as the positional target).' },
  { name: '--output', alias: '-o', type: 'string', description: 'Write output directly to file path.' },
  { name: '--quiet', type: 'boolean', description: 'Suppress stderr diagnostics.' },
]);

export const ANALYSIS_EXIT_CODES: readonly CliExitCodeSpec[] = Object.freeze([
  ...COMMON_EXIT_CODES,
  { code: CLI_EXIT_CODES.ENTITY_NOT_FOUND, meaning: 'ENTITY_NOT_FOUND', description: 'Specified file or symbol target could not be resolved or found.' },
]);

export const INSPECT_COMMAND_SPEC: CliCommandSpec = Object.freeze({
  name: 'inspect',
  path: Object.freeze(['inspect']),
  summary: 'Inspect a file or symbol definition, direct relations, and evidence.',
  description: 'Analysis API to inspect target metadata, direct outgoing/incoming dependencies, related tests, and evidence.',
  category: 'analysis',
  options: Object.freeze([
    { name: 'target', type: 'string' as const, required: true, description: 'Target file path or symbol name.' },
    { name: '--type', type: 'string' as const, description: 'Target type (file, symbol).', choices: ['file', 'symbol'], defaultValue: 'file' },
    ...ANALYSIS_COMMON_OPTIONS,
  ]),
  outputFormats: JSON_ONLY_FORMATS,
  defaultFormat: 'json',
  exitCodes: ANALYSIS_EXIT_CODES,
  examples: Object.freeze([
    { description: 'Inspect a file and its relations', command: 'codeprep inspect src/order.ts' },
    { description: 'Inspect a symbol definition', command: 'codeprep inspect OrderService --type symbol' },
    { description: 'Inspect a symbol within a specific file', command: 'codeprep inspect readConfig --type symbol --file packages/config/src/parse.ts' },
  ]),
  mcpEquivalent: 'codeprep_inspect',
  sharedUseCase: 'InspectRepositoryTargetUseCase',
});

export const RELATED_COMMAND_SPEC: CliCommandSpec = Object.freeze({
  name: 'related',
  path: Object.freeze(['related']),
  summary: 'Find files or symbols related to the target with direction and evidence.',
  description: 'Analysis API to discover related entities via outgoing, incoming, or bidirectional structural relations.',
  category: 'analysis',
  options: Object.freeze([
    { name: 'target', type: 'string' as const, required: true, description: 'Target file path or symbol name.' },
    { name: '--type', type: 'string' as const, description: 'Target type (file, symbol).', choices: ['file', 'symbol'], defaultValue: 'file' },
    { name: '--direction', type: 'string' as const, description: 'Traversal direction.', choices: ['both', 'outgoing', 'incoming'], defaultValue: 'both' },
    { name: '--limit', type: 'number' as const, description: 'Max related candidates to return.', defaultValue: 20 },
    ...ANALYSIS_COMMON_OPTIONS,
  ]),
  outputFormats: JSON_ONLY_FORMATS,
  defaultFormat: 'json',
  exitCodes: ANALYSIS_EXIT_CODES,
  examples: Object.freeze([
    { description: 'Find all related files with evidence', command: 'codeprep related src/order.ts' },
    { description: 'Find only incoming dependencies', command: 'codeprep related src/order.ts --direction incoming' },
    { description: 'Find related for a qualified symbol', command: 'codeprep related readConfig --type symbol --file packages/config/src/parse.ts' },
  ]),
  mcpEquivalent: 'codeprep_related',
  sharedUseCase: 'RelatedRepositoryTargetsUseCase',
});

export const IMPACT_COMMAND_SPEC: CliCommandSpec = Object.freeze({
  name: 'impact',
  path: Object.freeze(['impact']),
  summary: 'Analyze evidence-backed impact candidates if target file or symbol is changed.',
  description: 'Analysis API to identify potentially affected dependents, tests, co-change files, and docs.',
  category: 'analysis',
  options: Object.freeze([
    { name: 'target', type: 'string' as const, required: true, description: 'Target file path or symbol name.' },
    { name: '--type', type: 'string' as const, description: 'Target type (file, symbol).', choices: ['file', 'symbol'], defaultValue: 'file' },
    { name: '--limit', type: 'number' as const, description: 'Max impact candidates to return.', defaultValue: 25 },
    ...ANALYSIS_COMMON_OPTIONS,
  ]),
  outputFormats: JSON_ONLY_FORMATS,
  defaultFormat: 'json',
  exitCodes: ANALYSIS_EXIT_CODES,
  examples: Object.freeze([
    { description: 'Analyze impact for a file change', command: 'codeprep impact src/order.ts' },
    { description: 'Analyze impact for a symbol change', command: 'codeprep impact OrderService --type symbol' },
    { description: 'Analyze impact for a qualified symbol', command: 'codeprep impact readConfig --type symbol --file packages/config/src/parse.ts' },
  ]),
  mcpEquivalent: 'codeprep_impact',
  sharedUseCase: 'AnalyzeImpactUseCase',
});

export const CANONICAL_COMMAND_CATALOG: readonly CliCommandSpec[] = Object.freeze([
  COMMANDS_COMMAND_SPEC,
  STATUS_COMMAND_SPEC,
  CONTEXT_PREPARE_COMMAND_SPEC,
  CONTEXT_PACK_COMMAND_SPEC,
  INSPECT_COMMAND_SPEC,
  RELATED_COMMAND_SPEC,
  IMPACT_COMMAND_SPEC,
]);
