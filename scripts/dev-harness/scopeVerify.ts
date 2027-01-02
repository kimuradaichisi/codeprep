import { runShellCommand, outputHarnessResult } from './commandRunner';
import { leadingDetails, testDetails } from './failureDetails';
import type { QualityGateItem } from './types';

export type ScopeType = 'docs' | 'cli' | 'mcp' | 'desktop' | 'package' | 'domain';
export type GateCommand = Readonly<{
  name: string;
  cmd: string;
  args: readonly string[];
  /** Set for checks that print their errors first; otherwise the failure list or the end is kept. */
  errorsFirst?: boolean;
}>;
export type ScopeVerifyResult = Readonly<{
  status: 'PASS' | 'FAIL';
  scope: string;
  durationMs: number;
  gates?: readonly QualityGateItem[];
}>;

const SCOPE_COMMANDS: Record<ScopeType, GateCommand> = {
  docs: { name: 'cli:docs:check', cmd: 'npm', args: ['run', 'cli:docs:check'] },
  cli: { name: 'cli:test', cmd: 'npm', args: ['run', 'cli:test'] },
  mcp: { name: 'mcp:test', cmd: 'npm', args: ['run', 'mcp:test'] },
  desktop: { name: 'desktop:test', cmd: 'npm', args: ['run', 'desktop:test'] },
  package: { name: 'cli:verify-install', cmd: 'npm', args: ['run', 'cli:verify-install'] },
  domain: { name: 'standards:changed', cmd: 'npm', args: ['run', 'lint:standards:changed'], errorsFirst: true },
};

const CODE_SCOPES: ReadonlySet<ScopeType> = new Set<ScopeType>(['cli', 'mcp', 'desktop', 'domain']);

/** Documents are where a left-over marker is easiest to miss. */
const DOCS_GATES: readonly GateCommand[] = [
  { name: 'conflict-markers', cmd: 'npm', args: ['run', 'lint:conflicts'], errorsFirst: true },
];

/** `--quiet` reports errors only, so warnings neither fail the gate nor push errors out of the details. */
const STATIC_GATES: readonly GateCommand[] = [
  { name: 'lint', cmd: 'npm', args: ['run', 'lint', '--', '--quiet'], errorsFirst: true },
  { name: 'check-types', cmd: 'npm', args: ['run', 'check-types'], errorsFirst: true },
];

export function scopeGates(scope: ScopeType): readonly GateCommand[] {
  if (scope === 'docs') return [...DOCS_GATES, SCOPE_COMMANDS[scope]];
  return CODE_SCOPES.has(scope) ? [...STATIC_GATES, SCOPE_COMMANDS[scope]] : [SCOPE_COMMANDS[scope]];
}

export function runSingleGate(gate: GateCommand, run = runShellCommand): QualityGateItem {
  const start = Date.now();
  const res = run(gate.cmd, gate.args);
  return {
    name: gate.name,
    status: res.success ? 'PASS' : 'FAIL',
    durationMs: Date.now() - start,
    details: res.success ? undefined : (gate.errorsFirst ? leadingDetails : testDetails)(res),
  };
}

function printScope(result: ScopeVerifyResult, gates: readonly QualityGateItem[]): void {
  console.log(`[Scope Verify (${result.scope}): ${result.status}] (${result.durationMs}ms)`);
  for (const gate of gates) {
    if (gates.length > 1) console.log(`  - ${gate.name}: ${gate.status} (${gate.durationMs}ms)`);
    if (gate.details) console.log(gate.details);
  }
}

export function executeScopeVerify(scope: string, format: 'text' | 'json' = 'text', run = runShellCommand): ScopeVerifyResult {
  if (!Object.prototype.hasOwnProperty.call(SCOPE_COMMANDS, scope)) {
    const valid = Object.keys(SCOPE_COMMANDS).join(', ');
    const problem = scope ? `Unknown scope: "${scope}"` : 'No scope was given';
    console.error(`[Scope Verify: FAIL] ${problem}. Valid scopes: ${valid}\nUsage: npm run verify:scope -- <scope> (without --scope)`);
    return { status: 'FAIL', scope, durationMs: 0 };
  }

  // Every gate runs, so one failure does not hide another.
  const gates = scopeGates(scope as ScopeType).map((gate) => runSingleGate(gate, run));
  const status = gates.every((gate) => gate.status === 'PASS') ? 'PASS' : 'FAIL';
  const durationMs = gates.reduce((total, gate) => total + gate.durationMs, 0);
  // A scope with a single command keeps its former result shape.
  const result: ScopeVerifyResult = { status, scope, durationMs, ...(gates.length > 1 ? { gates } : {}) };
  outputHarnessResult(result, format, () => printScope(result, gates));
  return result;
}
