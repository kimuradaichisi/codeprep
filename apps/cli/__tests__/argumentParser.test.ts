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
      'Cannot specify --task together with --task-file'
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

  it('rejects retired options, both as flags and as positional words', () => {
    for (const flag of ['--intent', '--scope', '--scope-target', '--symbol', '--anchor-symbol', '--strategy']) {
      expect(() => parseCliArguments(['--task', 't', flag, 'x'], {})).toThrow(`${flag} was retired`);
      expect(() => parseCliArguments(['--task', 't', `${flag}=x`], {})).toThrow('was retired');
    }
    expect(() => parseCliArguments(['--task', 't', 'fast'], {})).toThrow('was retired');
  });

  it('does not read retired options from the environment', () => {
    const args = parseCliArguments(['--task', 't'], { npm_config_strategy: 'fast', npm_config_scope: 'repo' });
    expect(args.task).toBe('t');
  });

  it('collects --file, --anchor-file and --explicit-path, and reads budgets', () => {
    const args = parseCliArguments(
      ['--task', 't', '--file', 'a.ts', '--anchor-file=b.ts', '--explicit-path', 'c.ts', '--max-files=3', '--max-tokens', '900'],
      {}
    );
    expect(args.files).toEqual(['a.ts', 'b.ts', 'c.ts']);
    expect(args.maxFiles).toBe(3);
    expect(args.maxTokens).toBe(900);
  });

  it('takes the value of --task as is, even when it starts with a dash', () => {
    expect(parseCliArguments(['--task', '--help is broken'], {}).task).toBe('--help is broken');
    expect(parseCliArguments(['--task', '-v'], {}).task).toBe('-v');
  });

  it('keeps the command-line task over the environment', () => {
    expect(parseCliArguments(['--task', 'cli'], { npm_config_goal: 'env', npm_config_task: 'env' }).task).toBe('cli');
  });

  it('rejects a positional text when no command was named', () => {
    expect(() => parseCliArguments(['some task'], {}, { positionalTask: false })).toThrow('Unexpected argument');
    expect(() => parseCliArguments(['--task', 't', 'extra'], {})).toThrow('Unexpected argument');
    expect(() => parseCliArguments(['--task', 't', '--goal', 'g'], {})).toThrow('Cannot specify --task together with --goal');
  });

  it('should parse --quiet flag', () => {
    const args = parseCliArguments(['--task', 'Fix bug', '--quiet']);
    expect(args.quiet).toBe(true);
  });

  it('should throw when --stdin is used with --task', () => {
    expect(() => parseCliArguments(['--stdin', '--task', 'Fix bug'])).toThrow(
      'Cannot specify --stdin together with --task'
    );
  });
});

