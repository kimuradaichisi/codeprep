// apps/mcp/tools/mcpRequestParser.ts
/*
 * Copyright 2026 CodePrep Contributors
 */

export interface ParsedMcpPrepareInput {
  readonly task: string;
  /** Files from `anchors` and `explicitPaths`, not yet checked against the workspace. */
  readonly pinnedPaths?: readonly string[];
  readonly maxCandidates: number;
  readonly enrichTopN: number;
  readonly tokenLimit: number;
}

interface McpBudget {
  readonly maxFiles?: number;
  readonly tokenLimit?: number;
}

const RETIRED_INPUTS: Readonly<Record<string, string>> = {
  intent: 'Describe the intent in the task text.',
  scope: 'Name the area in the task text, or pin files with explicitPaths.',
  strategy: 'The strategy follows the confidence; codeprep_build_context_pack selects one explicitly.',
};

export class McpRequestParser {
  public static parse(raw: unknown): ParsedMcpPrepareInput {
    if (!raw || typeof raw !== 'object') {
      throw new Error('Input must be an object');
    }
    const val = raw as Record<string, unknown>;
    this.assertNoRetiredInput(val);
    const budget = this.resolveBudget(val.budget);
    return Object.freeze({
      task: this.resolveGoal(val),
      pinnedPaths: this.resolvePinnedPaths(val),
      maxCandidates: this.resolveMaxCandidates(val.maxCandidates, budget.maxFiles),
      enrichTopN: typeof val.enrichTopN === 'number' ? Math.max(val.enrichTopN, 1) : 5,
      tokenLimit: this.resolveTokenLimit(val.tokenLimit, budget.tokenLimit),
    });
  }

  private static resolveTokenLimit(tokenLimit: unknown, budgetLimit = 40000): number {
    return typeof tokenLimit === 'number' ? Math.max(tokenLimit, 1000) : budgetLimit;
  }

  private static assertNoRetiredInput(val: Record<string, unknown>): void {
    for (const [name, replacement] of Object.entries(RETIRED_INPUTS)) {
      if (val[name] !== undefined) {
        throw new Error(`Input "${name}" was retired and is no longer accepted. ${replacement}`);
      }
    }
  }

  private static resolveGoal(val: Record<string, unknown>): string {
    const candidate = this.toText(val.goal) ?? this.toText(val.task);
    if (!candidate) {
      throw new Error('Field task must be a non-empty string');
    }
    return candidate;
  }

  private static toText(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
  }

  private static resolveMaxCandidates(maxCandidates: unknown, maxFiles?: number): number {
    const requested = typeof maxCandidates === 'number' ? maxCandidates : maxFiles ?? 10;
    return Math.min(Math.max(requested, 1), 50);
  }

  private static resolvePinnedPaths(val: Record<string, unknown>): readonly string[] | undefined {
    const anchored = Array.isArray(val.anchors) ? val.anchors.map((a: unknown) => this.toAnchorPath(a)) : [];
    const explicit = Array.isArray(val.explicitPaths)
      ? val.explicitPaths.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      : [];
    const paths = [...anchored, ...explicit].map((p) => p.trim());
    return paths.length > 0 ? Object.freeze(paths) : undefined;
  }

  private static toAnchorPath(item: unknown): string {
    const anchor = (item ?? {}) as Record<string, unknown>;
    if (anchor.kind === 'file' && typeof anchor.path === 'string' && anchor.path.trim()) return anchor.path;
    throw new Error('Only file anchors ({ "kind": "file", "path": "..." }) are accepted; other anchor kinds were retired.');
  }

  private static resolveBudget(budgetRaw: unknown): McpBudget {
    if (!budgetRaw || typeof budgetRaw !== 'object') return {};
    const b = budgetRaw as Record<string, unknown>;
    const rawTokens = this.toNumber(b.tokenLimit) ?? this.toNumber(b.maxTokens);
    const tokenLimit = rawTokens === undefined ? undefined : Math.max(500, rawTokens);
    return { maxFiles: this.toNumber(b.maxFiles), tokenLimit };
  }

  private static toNumber(value: unknown): number | undefined {
    return typeof value === 'number' ? value : undefined;
  }
}
