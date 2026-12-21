import { basename, resolve, dirname, join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { clipboard, dialog, ipcMain } from 'electron';
import type { Project } from '../../src/features/repository-context/domain/Project';
import { ProjectRegistryStore } from '../../src/features/repository-context/infrastructure/filesystem/ProjectRegistryStore';
import { readProjectFile, readProjectFileBytes, getProjectFileSize } from '../../src/features/repository-context/infrastructure/filesystem/ProjectFileContentReader';
import { listProjectFiles } from '../../src/features/repository-context/infrastructure/filesystem/ProjectFileTree';
import { toSaveOutputRequest } from './DesktopRequestParser';
import { saveOutputFile, type OutputFileDependencies } from './OutputFileSaver';
import { NO_READABLE_FILES, saveSelectedFilesZip, toSaveFilesZipRequest } from './SelectedFilesZipSaver';
import { handleListChangedFiles } from './ChangedFilesHandler';
import { handleScanFilesForSecrets } from './SecretScanHandler';
import { handleFindRelatedFiles } from './RelatedFilesHandler';
import { createRelatedFilesDependencies } from './RelatedFilesWiring';
import {
  createDesktopMainServices,
  createDesktopSessionState,
  type DesktopMainServices,
  type DesktopSessionState,
} from './DesktopComposition';

import { handleBuildTaskContext } from './TaskContextHandler';
import { handleDiscoverEntryPointCandidates } from './EntryPointDiscoveryHandler';
import {
  handleAnalyzeProjects,
  handleDiscoverFiles,
  handleGenerateOutput,
} from './DesktopAnalysisHandlers';

import {
  handleGetRepositoryIndexStatus,
  handleRefreshRepositoryIndex,
} from './RepositoryIndexHandler';

export const registerDesktopHandlers = (registryPath: string): void => {
  const registry = new ProjectRegistryStore(registryPath);
  const indexesDir = join(dirname(registryPath), 'indexes');
  const services = createDesktopMainServices();
  const session = createDesktopSessionState();
  registerProjectAndFileHandlers(registry, session);
  registerAnalysisAndContextHandlers(registry, indexesDir, services);
};

const registerProjectAndFileHandlers = (
  registry: ProjectRegistryStore,
  session: DesktopSessionState,
): void => {
  ipcMain.handle('chooseProjectFolder', createChooseProjectFolderHandler(openFolderDialog, session));
  ipcMain.handle('listProjectFiles', (_e, pId: unknown, opt: unknown) => listFiles(registry, session, pId, opt));
  ipcMain.handle('listProjects', () => listProjects(registry));
  ipcMain.handle('addProject', (_e, value: unknown) => addProject(registry, value));
  ipcMain.handle('removeProject', (_e, value: unknown) => removeProject(registry, value));
  ipcMain.handle('copyOutput', (_e, value: unknown) => copyOutput(value));
  ipcMain.handle('saveOutput', (_e, value: unknown) => saveOutput(value));
  ipcMain.handle('saveFilesZip', (_e, value: unknown) => saveFilesZip(registry, value));
  ipcMain.handle('readFileContent', (_e, pId: unknown, rel: unknown) => readFileContent(registry, pId, rel));
  ipcMain.handle('cancelScanProjectFiles', () => cancelScanFiles(session));
  ipcMain.handle('getScanProgress', () => getScanProgress(session));
};

const registerAnalysisAndContextHandlers = (
  registry: ProjectRegistryStore,
  indexesDir: string,
  services: DesktopMainServices,
): void => {
  ipcMain.handle('analyzeProjects', (_e, value: unknown) => handleAnalyzeProjects(registry, value, services));
  ipcMain.handle('discoverFiles', (_e, value: unknown) => handleDiscoverFiles(registry, value, services));
  ipcMain.handle('generateOutput', (_e, value: unknown) => handleGenerateOutput(registry, value, services));
  ipcMain.handle('findRelatedFiles', (_e, pId: unknown, value: unknown) => handleFindRelatedFiles(createRelatedFilesDependencies(() => listProjects(registry)), pId, value));
  ipcMain.handle('scanFilesForSecrets', (_e, value: unknown) => handleScanFilesForSecrets({
    listProjects: () => listProjects(registry),
    readFile: readProjectFileBytes,
  }, value));
  ipcMain.handle('listChangedFiles', (_e, pId: unknown, value: unknown) => handleListChangedFiles({
    listProjects: () => listProjects(registry),
    listChanged: (root, query) => services.gitChangedFiles.list(root, query),
  }, pId, value));
  ipcMain.handle('buildTaskContext', (_e, value: unknown) => handleBuildTaskContext(registry, value, services));
  ipcMain.handle('discoverEntryPointCandidates', (_e, val: unknown) => handleDiscoverEntryPointCandidates(registry, val, services));
  ipcMain.handle('getRepositoryIndexStatus', (_e, wsId: unknown) => handleGetRepositoryIndexStatus(indexesDir, wsId));
  ipcMain.handle('refreshRepositoryIndex', (_e, wsId: unknown) => handleRefreshRepositoryIndex(registry, indexesDir, wsId));
};

export type OpenFolderDialog = (defaultPath?: string) => Promise<Readonly<{ canceled: boolean; filePaths: readonly string[] }>>;

export const createChooseProjectFolderHandler = (
  openDialog: OpenFolderDialog,
  session: DesktopSessionState = createDesktopSessionState(),
) =>
  async (): Promise<string | undefined> => {
    try {
      const res = await openDialog(session.getLastChosenPath());
      const chosen = res.canceled ? undefined : res.filePaths[0];
      if (chosen) session.setLastChosenPath(chosen);
      return chosen;
    } catch {
      throw new Error('Unable to choose a project folder.');
    }
  };

const openFolderDialog = (defaultPath?: string) => dialog.showOpenDialog({
  properties: ['openDirectory'], defaultPath: defaultPath ? dirname(defaultPath) : undefined,
});

const listProjects = async (registry: ProjectRegistryStore) => (await registry.readAll()).projects;

const requiredString = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} is required.`);
  return value;
};

const cancelScanFiles = async (session: DesktopSessionState): Promise<void> => {
  session.cancelScan();
};

const getScanProgress = async (session: DesktopSessionState): Promise<Readonly<{ count: number }>> => ({
  count: session.getScanCount(),
});

const parseUseGitignore = (optVal: unknown): boolean | undefined =>
  optVal && typeof optVal === 'object' && typeof (optVal as { useGitignore?: unknown }).useGitignore === 'boolean'
    ? (optVal as { useGitignore?: boolean }).useGitignore
    : undefined;

const listFiles = async (
  registry: ProjectRegistryStore,
  session: DesktopSessionState,
  pIdVal: unknown,
  optVal: unknown,
) => {
  const projectId = requiredString(pIdVal, 'Project id');
  const useGitignore = parseUseGitignore(optVal);
  const project = (await listProjects(registry)).find(item => item.id === projectId);
  if (!project) throw new Error('Project was not found.');
  const controller = session.startScan();
  try {
    const relativePaths = await listProjectFiles(project.rootPath, {
      useGitignore,
      signal: controller.signal,
      onProgress: (count) => { session.updateScanProgress(count); },
    });
    return await fetchFileSizes(project, relativePaths, controller.signal);
  } finally {
    session.finishScan(controller);
  }
};

async function fetchFileSizes(
  project: Project,
  paths: readonly string[],
  signal?: AbortSignal
): Promise<readonly Readonly<{ relativePath: string; size: number }>[]> {
  const concurrency = 32;
  const results: { relativePath: string; size: number }[] = new Array(paths.length);
  let cursor = 0;

  const worker = async () => {
    while (cursor < paths.length) {
      if (signal?.aborted) return;
      const index = cursor++;
      const rel = paths[index];
      const size = await getProjectFileSize(project, rel);
      results[index] = { relativePath: rel, size };
    }
  };

  const pool = Array.from({ length: Math.min(concurrency, paths.length) }, worker);
  await Promise.all(pool);
  return results.filter(Boolean);
}

const addProject = async (registry: ProjectRegistryStore, value: unknown) => {
  const rootPath = requiredString(value, 'Project path');
  const projects = [...await listProjects(registry), createProject(rootPath)];
  await registry.saveAll(projects);
  return projects;
};

const removeProject = async (registry: ProjectRegistryStore, value: unknown) => {
  const projectId = requiredString(value, 'Project id');
  const projects = (await listProjects(registry)).filter(project => project.id !== projectId);
  await registry.saveAll(projects);
  return projects;
};

const readFileContent = async (registry: ProjectRegistryStore, pId: unknown, relPath: unknown) => {
  const project = (await listProjects(registry)).find(item => item.id === requiredString(pId, 'Project id'));
  if (!project) throw new Error('Project was not found.');
  const content = await readProjectFile(project, requiredString(relPath, 'Relative path'));
  if (content === undefined) throw new Error('Unable to read file.');
  return content;
};

const copyOutput = (value: unknown) => clipboard.writeText(requiredString(value, 'Output'));

const defaultOutputFileDeps: OutputFileDependencies = {
  showSaveDialog: options => dialog.showSaveDialog(options as unknown as Parameters<typeof dialog.showSaveDialog>[0]),
  writeFile: (path, content) => writeFile(path, content, 'utf8'),
  now: () => new Date(),
};

export const saveOutput = async (value: unknown, deps = defaultOutputFileDeps) => {
  try {
    const request = toSaveOutputRequest(value);
    return await saveOutputFile(deps, request);
  } catch (error) {
    if (error instanceof Error && error.message === 'Invalid save output request.') throw error;
    throw new Error('Unable to save the generated output.');
  }
};

export const saveFilesZip = async (registry: ProjectRegistryStore, value: unknown) => {
  const request = toSaveFilesZipRequest(value);
  try {
    return await saveSelectedFilesZip({
      listProjects: () => listProjects(registry),
      readFile: readProjectFileBytes,
      showSaveDialog: defaultOutputFileDeps.showSaveDialog,
      writeFile: (path, data) => writeFile(path, data),
      now: () => new Date(),
    }, request);
  } catch (error) {
    if (error instanceof Error && error.message === NO_READABLE_FILES) throw error;
    throw new Error('Unable to save the selected files as ZIP.');
  }
};

const createProject = (rootPath: string): Project => {
  const resolvedPath = resolve(rootPath);
  return { id: randomUUID(), name: basename(resolvedPath), rootPath: resolvedPath };
};
