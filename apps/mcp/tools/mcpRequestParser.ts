// apps/mcp/tools/mcpRequestParser.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import type { InputRules } from '../validation/toolInput';

export interface ParsedMcpPrepareInput {
  readonly task: string;
  /** Files from `anchors` and `explicitPaths`, not yet checked against the workspace. */
  readonly pinnedPaths?: readonly string[];
  readonly maxCandidates: number;
  readonly enrichTopN: number;
  readonly tokenLimit: number;
}

/** Arguments that already passed the tool's input schema and `prepareInputRules`. */
export interface McpPrepareInput {
  readonly task?: string;
  readonly goal?: string;
  readonly anchors?: readonly Readonly<{ kind: 'file'; path: string }>[];
  readonly explicitPaths?: readonly string[];
  readonly budget?: Readonly<{ maxFiles?: number; maxTokens?: number }>;
  readonly maxCandidates?: number;
  readonly enrichTopN?: number;
  readonly tokenLimit?: number;
}

const RETIRED_INPUTS: Readonly<Record<string, string>> = {
  intent: 'Describe the intent in the task text.',
  scope: 'Name the area in the task text, or pin files with explicitPaths.',
  strategy: 'The strategy follows the confidence; codeprep_build_context_pack selects one explicitly.',
};

function isFileAnchor(item: unknown): boolean {
  const anchor = (item ?? {}) as Readonly<Record<string, unknown>>;
  return anchor.kind === 'file' && typeof anchor.path === 'string' && anchor.path.trim().length > 0;
}

export const prepareInputRules: InputRules = Object.freeze({
  retired: RETIRED_INPUTS,
  explain: ({ anchors }) => {
    if (!Array.isArray(anchors) || anchors.every(isFileAnchor)) return;
    throw new Error('Only file anchors ({ "kind": "file", "path": "..." }) are accepted; other anchor kinds were retired.');
  },
  combine: ({ task, goal }) => {
    if (task !== undefined && goal !== undefined) {
      throw new Error('Fields "goal" and "task" cannot be given together. Pass one of them.');
    }
    if (task === undefined && goal === undefined) {
      throw new Error('Field "task" (or "goal") is required (a non-empty string).');
    }
  },
});

export class McpRequestParser {
  /** Applies the defaults and merges the fields that mean the same thing. */
  public static parse(input: McpPrepareInput): ParsedMcpPrepareInput {
    return Object.freeze({
      task: (input.goal ?? input.task ?? '').trim(),
      pinnedPaths: this.resolvePinnedPaths(input),
      maxCandidates: input.maxCandidates ?? input.budget?.maxFiles ?? 10,
      enrichTopN: input.enrichTopN ?? 5,
      tokenLimit: input.tokenLimit ?? input.budget?.maxTokens ?? 40000,
    });
  }

  private static resolvePinnedPaths(input: McpPrepareInput): readonly string[] | undefined {
    const anchored = (input.anchors ?? []).map((anchor) => anchor.path);
    const paths = [...anchored, ...(input.explicitPaths ?? [])].map((p) => p.trim());
    return paths.length > 0 ? Object.freeze(paths) : undefined;
  }
}
