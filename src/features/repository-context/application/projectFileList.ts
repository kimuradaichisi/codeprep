/*
 * Copyright 2026 CodePrep Contributors
 */
import type { Project } from '../domain/Project';
import type { ProjectFilePort } from './ports';

export type ProjectFileList = (project: Project) => ReturnType<ProjectFilePort['list']>;

/** Lists each project once, however many files have their dependencies resolved. */
export function createProjectFileList(port: ProjectFilePort): ProjectFileList {
  const lists = new Map<string, ReturnType<ProjectFilePort['list']>>();
  return (project) => {
    const listed = lists.get(project.id) ?? port.list(project);
    lists.set(project.id, listed);
    return listed;
  };
}
