// evaluation/orchestrator-poc/stage2/runDryRun.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { FROZEN_TASKS } from './taskRegistry';
import { MockAgentAdapter } from './agentAdapter';
import { runTrial, computeComparisonSummary } from './runner';
import type { TrialResult } from './types';

const OUTPUT_DIR = 'D:/Users/kimur/Downloads/CodePrep-eval/agent-ab-stage2';

export function computePocHash(): string {
  const files = [
    path.join(__dirname, '../src/orchestrator.ts'),
    path.join(__dirname, '../src/snippetExtractor.ts'),
    path.join(__dirname, './promptBuilder.ts'),
    path.join(__dirname, './runner.ts'),
  ];
  const hash = crypto.createHash('sha256');
  for (const f of files) {
    if (fs.existsSync(f)) {
      hash.update(fs.readFileSync(f));
    }
  }
  return hash.digest('hex');
}

async function main() {
  console.log('Starting Phase 7N-H Stage 2 Dry-Run (Mock Evaluation)...');
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const pocHash = computePocHash();
  const smokeTask = FROZEN_TASKS[0]; // Task 1
  const mockAgent = new MockAgentAdapter();

  console.log(`Running Arm A (Bare AI) for ${smokeTask.id}...`);
  const resultA = await runTrial(smokeTask, 'A_BARE_AI', mockAgent, smokeTask.targetWorkspace, {
    runIndex: 1,
    modelName: 'mock-agent-dryrun',
    pocSourceHash: pocHash,
  });

  console.log(`Running Arm B (CodePrep C1) for ${smokeTask.id}...`);
  const resultB = await runTrial(smokeTask, 'B_CODEPREP_C1', mockAgent, smokeTask.targetWorkspace, {
    runIndex: 1,
    modelName: 'mock-agent-dryrun',
    pocSourceHash: pocHash,
  });

  const summary = computeComparisonSummary(resultA, resultB);

  writeDryRunReport(OUTPUT_DIR, resultA, resultB, summary, pocHash);
  console.log('Stage 2 Dry-Run completed successfully!');
}

function writeDryRunReport(
  outDir: string,
  resA: TrialResult,
  resB: TrialResult,
  summary: ReturnType<typeof computeComparisonSummary>,
  pocHash: string
) {
  const report = {
    evaluatedAt: new Date().toISOString(),
    pocSourceHash: pocHash,
    results: [resA, resB],
    summary,
  };
  fs.writeFileSync(
    path.join(outDir, 'dryrun-report.json'),
    JSON.stringify(report, null, 2),
    'utf8'
  );

  let doc = `# Phase 7N-H Stage 2 — Dry-Run Smoke Evaluation Report\n\n`;
  doc += `- **Poc Source SHA-256**: \`${pocHash}\`\n`;
  doc += `- **Smoke Task**: \`${resA.taskId}\`\n\n`;
  doc += `| Metric | Arm A (Bare AI) | Arm B (AI + CodePrep C1) | Delta (B vs A) |\n`;
  doc += `| :--- | :--- | :--- | :--- |\n`;
  doc += `| Task Success | ${resA.taskSuccess} | ${resB.taskSuccess} | - |\n`;
  doc += `| Search Tool Calls | ${resA.usage.searchToolCalls} | ${resB.usage.searchToolCalls} | ${(summary.searchToolDeltaRatio * 100).toFixed(1)}% |\n`;
  doc += `| Read Tool Calls | ${resA.usage.readToolCalls} | ${resB.usage.readToolCalls} | - |\n`;
  doc += `| Total Tokens | ${resA.usage.totalTokens} | ${resB.usage.totalTokens} | ${(summary.tokenDeltaRatio * 100).toFixed(1)}% |\n`;
  doc += `| CodePrep Prep Wall (ms) | - | ${resB.codePrepBurden?.prepWallMs ?? 0} ms | - |\n`;
  doc += `| Total Wall Time (ms) | ${resA.wallMs} ms | ${resB.wallMs} ms | ${(summary.totalWallMsDeltaRatio * 100).toFixed(1)}% |\n`;

  fs.writeFileSync(path.join(outDir, 'dryrun-report.md'), doc, 'utf8');
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Fatal Dry-Run Error:', err);
    process.exit(1);
  });
}
