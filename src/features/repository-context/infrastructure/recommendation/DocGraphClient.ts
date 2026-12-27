import * as fs from 'fs';
import * as path from 'path';
import { nodeProcessRunner, type ProcessRunner } from '../search/RipgrepClient';
import type { DocGraphPort, DocGraphRelation } from '../../application/ports';
import type { Project } from '../../domain/Project';
import { isFullyQualifiedPath } from '../../../../shared/infrastructure/process/resolveExecutable';

export class DocGraphClient implements DocGraphPort {
  private warnedRelativePath = false;

  public constructor(
    private readonly runner: ProcessRunner = nodeProcessRunner,
  ) {}

  public async findRelated(project: Project, relativePath: string): Promise<readonly DocGraphRelation[]> {
    const dbPath = path.join(project.rootPath, '.docgraph', 'graph.db');
    if (!fs.existsSync(dbPath)) {
      return [];
    }

    const command = this.resolveCommand();
    if (!command) return [];

    try {
      const output = await this.runner.run(
        command,
        ['related', relativePath, '--format', 'json'],
        project.rootPath
      );

      if (output.exitCode !== 0) {
        return [];
      }

      const data: unknown = JSON.parse(output.stdout);
      return relatedEntries(data).flatMap(toRelation);
    } catch {
      return [];
    }
  }

  // Never a file from the analyzed repository: only the user's explicit absolute path, or PATH.
  private resolveCommand(): string | undefined {
    const envPath = process.env.CODEPREP_DOCGRAPH_PATH;
    if (!envPath) return 'docgraph';
    if (isFullyQualifiedPath(envPath)) return envPath;
    this.warnRelativePath(envPath);
    return undefined;
  }

  private warnRelativePath(envPath: string): void {
    if (this.warnedRelativePath) return;
    this.warnedRelativePath = true;
    console.warn(`[DocGraphClient] CODEPREP_DOCGRAPH_PATH must be an absolute path. DocGraph is not used: ${envPath}`);
  }
}

type RelatedEntry = Readonly<{ path: string; reason: string; confidence: number }>;

const relatedEntries = (value: unknown): readonly unknown[] => {
  if (!isRecord(value) || !Array.isArray(value.related)) return [];
  return value.related;
};

const toRelation = (value: unknown): readonly [DocGraphRelation] | readonly [] => {
  if (!isRecord(value) || !isRelatedEntry(value)) return [];
  return [{ path: value.path, reason: value.reason, confidence: value.confidence }];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isRelatedEntry = (value: Record<string, unknown>): value is RelatedEntry =>
  typeof value.path === 'string' && isRelativePath(value.path) &&
  typeof value.reason === 'string' && value.reason.trim().length > 0 &&
  typeof value.confidence === 'number' && Number.isFinite(value.confidence) &&
  value.confidence >= 0 && value.confidence <= 1;

const isRelativePath = (value: string): boolean =>
  value.length > 0 && !value.startsWith('/') && !/^[a-zA-Z]:[\\/]/.test(value) &&
  !value.split(/[\\/]/).includes('..');
