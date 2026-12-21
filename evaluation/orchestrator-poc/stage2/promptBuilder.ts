// evaluation/orchestrator-poc/stage2/promptBuilder.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import type { TaskDefinition, ExperimentalArm } from './types';

export interface BuiltPrompt {
  readonly systemPrompt: string;
  readonly userMessage: string;
  readonly arm: ExperimentalArm;
}

export function buildExperimentPrompt(
  task: TaskDefinition,
  arm: ExperimentalArm,
  c1ProjectionJson?: string
): BuiltPrompt {
  const systemPrompt = [
    'You are an autonomous senior software engineer working in a local git repository.',
    'You have access to tools to search files, read contents, and make code modifications.',
    'Follow clean code principles and make minimal, high-precision edits to satisfy the task.',
  ].join('\n');

  const anchorSection = [
    '### Task Anchor (Provided to all arms):',
    `- Target File: \`${task.anchor.filePath}\``,
    `- Target Symbol: \`${task.anchor.symbolName}\``,
  ].join('\n');

  let contextSection = '';
  if (arm === 'B_CODEPREP_C1') {
    if (!c1ProjectionJson) {
      throw new Error('Arm B requires C1 projection JSON, but none was provided.');
    }
    contextSection = [
      '',
      '### CodePrep Analysis Context (Pre-computed projection):',
      'The following structured repository context has been prepared for you.',
      'It contains relevant symbol definitions, consumer references, and snippet excerpts.',
      '```json',
      c1ProjectionJson,
      '```',
    ].join('\n');
  }

  const instructions = [
    '### Instructions:',
    `1. ${task.userPrompt}`,
    '2. You may use search and read tools as needed to verify or explore dependencies.',
    '3. Implement the requested modification cleanly.',
  ].join('\n');

  const userMessage = [
    `# Task: ${task.title}`,
    '',
    anchorSection,
    contextSection,
    '',
    instructions,
  ].filter(Boolean).join('\n');

  return { systemPrompt, userMessage, arm };
}
