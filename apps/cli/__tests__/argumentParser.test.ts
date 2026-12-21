/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { parseCliArguments } from '../argumentParser';

describe('parseCliArguments', () => {
  it('should parse --task option correctly', () => {
    const args = parseCliArguments(['--task', 'Fix checkout issue']);
    expect(args.task).toBe('Fix checkout issue');
    expect(args.format).toBe('json');
    expect(args.pack).toBe(false);
    expect(args.workspace).toBe(process.cwd());
  });

  it('should parse --workspace and alias -w', () => {
    const args1 = parseCliArguments(['--task', 'test', '--workspace', 'C:/my-project']);
    expect(args1.workspace).toBe(path.resolve('C:/my-project'));

    const args2 = parseCliArguments(['--task', 'test', '-w', 'D:/other']);
    expect(args2.workspace).toBe(path.resolve('D:/other'));

    const args3 = parseCliArguments(['--task', 'test', '--workspace=D:/other']);
    expect(args3.workspace).toBe(path.resolve('D:/other'));
  });

  it('should parse --format markdown and --pack', () => {
    const args = parseCliArguments(['--task', 'test', '--format', 'markdown', '--pack']);
    expect(args.format).toBe('markdown');
    expect(args.pack).toBe(true);
  });

  it('should parse --output and alias -o', () => {
    const args = parseCliArguments(['--task', 'test', '--output', 'out.json']);
    expect(args.output).toBe(path.resolve('out.json'));
  });

  it('should read task from --task-file', () => {
    const tmpFile = path.resolve(__dirname, 'tmp_task_test.txt');
    fs.writeFileSync(tmpFile, 'Task from file\n', 'utf-8');
    try {
      const args = parseCliArguments(['--task-file', tmpFile]);
      expect(args.task).toBe('Task from file');
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  });

  it('should throw when both --task and --task-file are provided', () => {
    expect(() => parseCliArguments(['--task', 't', '--task-file', 'f'])).toThrow(
      'Cannot specify both --task and --task-file'
    );
  });

  it('should throw when neither --task nor --task-file is provided', () => {
    expect(() => parseCliArguments([])).toThrow('Either --task or --task-file must be specified');
  });

  it('should throw when invalid format is provided', () => {
    expect(() => parseCliArguments(['--task', 't', '--format', 'xml'])).toThrow('Invalid format: xml');
  });

  it('should fallback to positional arguments and env variables for Windows npm resilience', () => {
    const args1 = parseCliArguments(['Fix positional issue']);
    expect(args1.task).toBe('Fix positional issue');

    const args2 = parseCliArguments(['Fix issue', 'markdown']);
    expect(args2.task).toBe('Fix issue');
    expect(args2.format).toBe('markdown');

    const env = { npm_config_pack: 'true', npm_config_workspace: 'D:/ws' };
    const args3 = parseCliArguments(['Fix issue'], env as any);
    expect(args3.pack).toBe(true);
    expect(args3.workspace).toBe(path.resolve('D:/ws'));
  });

  it('should parse --strategy option correctly and validate', () => {
    const args = parseCliArguments(['--task', 't', '--strategy', 'standard']);
    expect(args.strategy).toBe('standard');

    const fastArgs = parseCliArguments(['--task', 't', '--strategy', 'fast']);
    expect(fastArgs.strategy).toBe('fast');

    expect(() => parseCliArguments(['--task', 't', '--strategy', 'knowledge'])).toThrow('Invalid strategy: knowledge');
    expect(() => parseCliArguments(['--task', 't', '--strategy', 'unknown'])).toThrow('Invalid strategy: unknown');
  });

  it('should parse ContextRequest options (--goal, --intent, --file, --symbol, --scope)', () => {
    const args = parseCliArguments([
      '--goal', 'Refactor billing logic',
      '--intent', 'review',
      '--file', 'src/billing/service.ts',
      '--symbol', 'processPayment',
      '--scope', 'directory',
      '--scope-target', 'src/billing',
    ]);

    expect(args.task).toBe('Refactor billing logic');
    expect(args.request!.goal).toBe('Refactor billing logic');
    expect(args.request!.intent).toBe('review');
    expect(args.request!.anchors).toHaveLength(2);
    expect(args.request!.anchors[0]).toEqual({ kind: 'file', path: 'src/billing/service.ts' });
    expect(args.request!.anchors[1]).toEqual({ kind: 'symbol', name: 'processPayment' });
    expect(args.request!.scope).toEqual({ kind: 'directory', path: 'src/billing' });
  });

  it('should construct legacy request when only --task is supplied', () => {
    const args = parseCliArguments(['--task', 'Fix bug']);
    expect(args.request!.goal).toBe('Fix bug');
    expect(args.request!.intent).toBe('change');
    expect(args.request!.anchors).toHaveLength(0);
    expect(args.request!.scope).toEqual({ kind: 'auto' });
  });

  it('should parse --quiet flag', () => {
    const args = parseCliArguments(['--task', 'Fix bug', '--quiet']);
    expect(args.quiet).toBe(true);
  });

  it('should throw when --stdin is used with --task', () => {
    expect(() => parseCliArguments(['--stdin', '--task', 'Fix bug'])).toThrow(
      'Cannot specify --stdin together with --task or --task-file'
    );
  });
});

