// apps/desktop/DesktopComposition.ts
import { DependencyScanner } from '../../src/features/engine/application/DependencyScanner';
import type {
  ContextFormatterPort,
  DocGraphPort,
  FileContentPort,
  FileSizePort,
  GitHistoryPort,
  GitMetadataPort,
  ProjectFilePort,
  RecommendationSourcePort,
  RipgrepPort,
} from '../../src/features/repository-context/application/ports';
import type { Project } from '../../src/features/repository-context/domain/Project';
import {
  canReadProjectFile,
  getProjectFileSize,
  readProjectFile,
} from '../../src/features/repository-context/infrastructure/filesystem/ProjectFileContentReader';
import { listProjectFiles } from '../../src/features/repository-context/infrastructure/filesystem/ProjectFileTree';
import { DesktopContextFormatter } from '../../src/features/repository-context/infrastructure/formatting/DesktopContextFormatter';
import { GitChangedFilesReader } from '../../src/features/repository-context/infrastructure/git/GitChangedFilesReader';
import { GitCoChangeClient } from '../../src/features/repository-context/infrastructure/git/GitCoChangeClient';
import { GitHistoryReader } from '../../src/features/repository-context/infrastructure/git/GitHistoryReader';
import { GitMetadataClient } from '../../src/features/repository-context/infrastructure/git/GitMetadataClient';
import { DirectoryProximityClient } from '../../src/features/repository-context/infrastructure/recommendation/DirectoryProximityClient';
import { DocGraphClient } from '../../src/features/repository-context/infrastructure/recommendation/DocGraphClient';
import { MarkdownRecommendationClient } from '../../src/features/repository-context/infrastructure/recommendation/MarkdownRecommendationClient';
import { RipgrepClient } from '../../src/features/repository-context/infrastructure/search/RipgrepClient';

export type DesktopRecommendations = Readonly<{
  markdownLink: RecommendationSourcePort;
  nameHeading: RecommendationSourcePort;
  gitCoChange: RecommendationSourcePort;
  directoryProximity: RecommendationSourcePort;
}>;

export type DesktopMainServices = Readonly<{
  fileContent: FileContentPort;
  fileSize: FileSizePort;
  files: ProjectFilePort;
  ripgrep: RipgrepPort;
  gitMetadata: GitMetadataPort;
  gitHistory: GitHistoryPort;
  gitCoChange: GitCoChangeClient;
  gitChangedFiles: GitChangedFilesReader;
  dependencyScanner: DependencyScanner;
  docGraph: DocGraphPort;
  formatter: ContextFormatterPort;
  recommendations: DesktopRecommendations;
}>;

export type DesktopSessionState = Readonly<{
  getLastChosenPath: () => string | undefined;
  setLastChosenPath: (path: string) => void;
  startScan: () => AbortController;
  cancelScan: () => void;
  updateScanProgress: (count: number) => void;
  finishScan: (controller: AbortController) => void;
  getScanCount: () => number;
}>;

const createProjectFilePort = (fileSize: FileSizePort): ProjectFilePort => ({
  list: async (project: Project) => {
    const relativePaths = await listProjectFiles(project.rootPath);
    return Promise.all(
      relativePaths.map(async (rel) => ({ relativePath: rel, size: await fileSize.getSize(project, rel) })),
    );
  },
});

const createRecommendations = (
  fileContent: FileContentPort,
  files: ProjectFilePort,
  gitCoChange: RecommendationSourcePort,
): DesktopRecommendations => ({
  markdownLink: new MarkdownRecommendationClient(fileContent, files, 'markdownLink'),
  nameHeading: new MarkdownRecommendationClient(fileContent, files, 'nameHeading'),
  gitCoChange,
  directoryProximity: new DirectoryProximityClient(files),
});

/**
 * Desktop Main プロセスで共有するインフラクライアントとポートを生成する。
 */
export const createDesktopMainServices = (): DesktopMainServices => {
  const fileContent: FileContentPort = { canRead: canReadProjectFile, read: readProjectFile };
  const fileSize: FileSizePort = { getSize: getProjectFileSize };
  const files = createProjectFilePort(fileSize);
  const gitCoChange = new GitCoChangeClient();
  return {
    fileContent,
    fileSize,
    files,
    ripgrep: new RipgrepClient(),
    gitMetadata: new GitMetadataClient(),
    gitHistory: new GitHistoryReader(),
    gitCoChange,
    gitChangedFiles: new GitChangedFilesReader(),
    dependencyScanner: new DependencyScanner(),
    docGraph: new DocGraphClient(),
    formatter: new DesktopContextFormatter(),
    recommendations: createRecommendations(fileContent, files, gitCoChange),
  };
};

/**
 * Desktop Main セッション単位の可変状態（直近選択パス・スキャン進捗/キャンセル制御）を生成する。
 */
export const createDesktopSessionState = (): DesktopSessionState => {
  let lastChosenPath: string | undefined = undefined;
  let activeScanController: AbortController | undefined = undefined;
  let currentScannedCount = 0;

  return {
    getLastChosenPath: () => lastChosenPath,
    setLastChosenPath: (path: string) => { lastChosenPath = path; },
    startScan: () => {
      const controller = new AbortController();
      activeScanController = controller;
      currentScannedCount = 0;
      return controller;
    },
    cancelScan: () => {
      if (!activeScanController) return;
      activeScanController.abort();
      activeScanController = undefined;
    },
    updateScanProgress: (count: number) => { currentScannedCount = count; },
    finishScan: (controller: AbortController) => {
      if (activeScanController === controller) activeScanController = undefined;
    },
    getScanCount: () => currentScannedCount,
  };
};
