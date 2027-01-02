import * as fs from 'node:fs';
import * as path from 'node:path';
import { runShellCommand, outputHarnessResult } from './commandRunner';
import { readTestCounts } from './testCounts';
import { detectChangedFiles } from './changedFiles';
import { executeScopeVerify, runSingleGate } from './scopeVerify';
import type { FastVerifyResult, FinalVerifyResult, QualityGateItem } from './types';

function findColocatedTest(srcFile: string): string | undefined {
  const dir = path.dirname(srcFile);
  const base = path.basename(srcFile, path.extname(srcFile));
  const candidates = [
    path.join(dir, `${base}.test.ts`),
    path.join(dir, `${base}.test.tsx`),
    path.join(dir, '__tests__', `${base}.test.ts`),
    path.join(dir, '__tests__', `${base}.test.tsx`),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c.replace(/\\/g, '/');
  }
  return undefined;
}

function discoverAffectedTests(sourceFiles: readonly string[]): { targets: string[]; unresolved: string[] } {
  const targets: string[] = [];
  const unresolved: string[] = [];
  for (const src of sourceFiles) {
    const testFile = findColocatedTest(src);
    if (testFile) targets.push(testFile);
    else unresolved.push(src);
  }
  return { targets: Array.from(new Set(targets)), unresolved };
}

function runIndividualTests(testFiles: readonly string[]): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  for (const testFile of testFiles) {
    const res = runShellCommand('npx', ['vitest', 'run', testFile]);
    if (res.success) passed++;
    else failed++;
  }
  return { passed, failed };
}

function printFastSummary(res: FastVerifyResult, testCount: number, passed: number, unresolvedCount: number): void {
  console.log(`[Fast Verify: ${res.status}]`);
  console.log(`- Changed files: ${res.changedFiles}`);
  console.log(`- Standards: ${res.standards.status}, Compile: ${res.compile.status}`);
  console.log(`- Tests: ${passed}/${testCount} PASS (Unresolved: ${unresolvedCount})`);
}

export function executeFastVerify(format: 'text' | 'json' = 'text'): FastVerifyResult {
  const changed = detectChangedFiles();
  const stdRes = runShellCommand('npm', ['run', 'lint:standards:changed']);
  const tscRes = runShellCommand('npx', ['tsc', '-p', './', '--noEmit']);
  const { targets, unresolved } = discoverAffectedTests(changed.sourceFiles);
  const uniqueTests = Array.from(new Set([...changed.testFiles, ...targets]));
  const testResults = runIndividualTests(uniqueTests);

  const stdPass = stdRes.success ? 'PASS' : 'FAIL';
  const tscPass = tscRes.success ? 'PASS' : 'FAIL';
  const overall = stdPass === 'PASS' && tscPass === 'PASS' && testResults.failed === 0 ? 'PASS' : 'FAIL';

  const result: FastVerifyResult = {
    status: overall,
    changedFiles: changed.changedFiles.length,
    standards: { status: stdPass, details: stdRes.stderr || stdRes.stdout },
    compile: { status: tscPass, details: tscRes.stderr || tscRes.stdout },
    tests: { executed: uniqueTests.length, passed: testResults.passed, failed: testResults.failed, unresolvedTargets: unresolved },
  };

  outputHarnessResult(result, format, () => printFastSummary(result, uniqueTests.length, testResults.passed, unresolved.length));
  return result;
}

function saveFinalResult(result: FinalVerifyResult, phase: string): void {
  const outputDir = path.resolve(process.cwd(), '.codeprep/dev-harness', phase);
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(path.join(outputDir, 'final-verify.json'), JSON.stringify(result, null, 2), 'utf-8');
}

function printFinal(result: FinalVerifyResult): void {
  console.log(`[Final Verify: ${result.status}] Total Duration: ${result.totalDurationMs}ms`);
  for (const g of result.gates) {
    console.log(`  - ${g.name}: ${g.status} (${g.durationMs}ms)`);
    if (g.details) console.log(g.details);
  }
}

export function executeFinalVerify(phase = 'current', format: 'text' | 'json' = 'text', run = runShellCommand): FinalVerifyResult {
  const t0 = Date.now();
  // check already encompasses build, check-types, lint, lint:standards, and test:unit (all tests).
  // cli:verify-install tests packaging and distribution.
  // Duplicated sub-suite tests (desktop:test, cli:test, mcp:test, standards:changed) are removed to prevent double execution.
  let checkOutput = '';
  const runCheck: typeof runShellCommand = (command, args) => {
    const done = run(command, args);
    checkOutput = done.stdout;
    return done;
  };
  const gates: QualityGateItem[] = [
    runSingleGate({ name: 'check', cmd: 'npm', args: ['run', 'check'] }, runCheck),
    runSingleGate({ name: 'cli:verify-install', cmd: 'npm', args: ['run', 'cli:verify-install'] }, run),
  ];

  const result: FinalVerifyResult = {
    status: gates.every(g => g.status === 'PASS') ? 'PASS' : 'FAIL',
    gates: Object.freeze(gates),
    testCounts: readTestCounts(checkOutput),
    totalDurationMs: Date.now() - t0,
  };
  saveFinalResult(result, phase);
  outputHarnessResult(result, format, () => printFinal(result));
  return result;
}

/** The scope the command line names. Empty when it names none, so that nothing is run in its place. */
export function readScope(args: readonly string[]): string {
  const named = args.find((_, i) => args[i - 1] === '--scope');
  const positional = args.find(a => !a.startsWith('--') && a !== 'scope' && a !== 'final' && a !== 'fast');
  return named ?? positional ?? '';
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const mode = args.find((_, i) => args[i - 1] === '--mode') ?? (args.includes('final') ? 'final' : args.includes('scope') ? 'scope' : 'fast');
  const scope = readScope(args);
  const phase = args.find((_, i) => args[i - 1] === '--phase') ?? 'current';
  const format = args.includes('--format') && args[args.indexOf('--format') + 1] === 'json' ? 'json' : 'text';

  let resStatus: 'PASS' | 'FAIL' = 'PASS';
  if (mode === 'final') {
    resStatus = executeFinalVerify(phase, format).status;
  } else if (mode === 'scope') {
    resStatus = executeScopeVerify(scope, format).status;
  } else {
    resStatus = executeFastVerify(format).status;
  }
  if (resStatus === 'FAIL') process.exit(1);
}

