/*
 * Copyright 2026 CodePrep Contributors
 */
import type { RipgrepPort } from '../ports';
import type { ModuleStatementPort, RepositoryAnalysisPorts } from './analysisPorts';

/** The same question within one investigation is asked once, whoever asks it. */
function once<T>(): (key: string, ask: () => Promise<T>) => Promise<T> {
  const answers = new Map<string, Promise<T>>();
  return (key, ask) => {
    const known = answers.get(key) ?? ask();
    answers.set(key, known);
    return known;
  };
}

function cachedStatements(source: ModuleStatementPort): ModuleStatementPort {
  const read = once<Awaited<ReturnType<ModuleStatementPort['read']>>>();
  const own = once<Awaited<ReturnType<ModuleStatementPort['ownExport']>>>();
  return {
    read: (project, path) => read(path, () => source.read(project, path)),
    ownExport: (project, path, name) => own(JSON.stringify([path, name]), () => source.ownExport(project, path, name)),
    // Asked once, when a target is looked up.
    laterDeclarations: (project, path, name) => source.laterDeclarations(project, path, name),
  };
}

function cachedSearch(source: RipgrepPort): RipgrepPort {
  const search = once<Awaited<ReturnType<RipgrepPort['search']>>>();
  return {
    search: (project, query, contextLines, output) =>
      search(JSON.stringify([query, contextLines, output]), () => source.search(project, query, contextLines, output)),
  };
}

/** Ports for one investigation: each file is parsed once and each search is run once. */
export function withInvestigationCache(ports: RepositoryAnalysisPorts): RepositoryAnalysisPorts {
  return {
    ...ports,
    moduleStatements: ports.moduleStatements && cachedStatements(ports.moduleStatements),
    ripgrep: ports.ripgrep && cachedSearch(ports.ripgrep),
  };
}
