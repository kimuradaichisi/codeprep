/*
 * Copyright 2026 CodePrep Contributors
 */
import type { ModuleStatement, RepositoryAnalysisPorts } from './analysisPorts';

/** Ports for one investigation, in which each file's statements are read and parsed only once. */
export function withStatementCache(ports: RepositoryAnalysisPorts): RepositoryAnalysisPorts {
  const source = ports.moduleStatements;
  if (!source) return ports;
  const read = new Map<string, Promise<readonly ModuleStatement[]>>();
  return {
    ...ports,
    moduleStatements: {
      read: (project, path) => {
        const known = read.get(path) ?? source.read(project, path);
        read.set(path, known);
        return known;
      },
    },
  };
}
