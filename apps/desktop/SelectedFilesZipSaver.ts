import type { Project } from '../../src/features/repository-context/domain/Project';
import type { SaveFilesZipRequest, SaveFilesZipResult } from './DesktopApi';
import { formatTimestamp, type SaveDialogOptions, type SaveDialogResult } from './OutputFileSaver';
import { createZipArchive, type ZipEntry } from './zip/ZipArchiveWriter';
import { HANDOFF_README_NAME } from '../../src/features/repository-context/domain/handoff/HandoffReadme';

export type FilesZipDependencies = Readonly<{
  listProjects(): Promise<readonly Project[]>;
  readFile(project: Project, relativePath: string): Promise<Uint8Array | undefined>;
  showSaveDialog(options: SaveDialogOptions): Promise<SaveDialogResult>;
  writeFile(path: string, data: Uint8Array): Promise<void>;
  now(): Date;
}>;

type FileRef = SaveFilesZipRequest['files'][number];

type CollectedEntries = Readonly<{
  entries: readonly ZipEntry[];
  skippedPaths: readonly string[];
}>;

export const INVALID_ZIP_REQUEST = 'Invalid save zip request.';
export const NO_READABLE_FILES = 'None of the selected files could be read.';

export const MAX_README_LENGTH = 1_000_000;

export const parseFileRefList = (value: unknown): readonly FileRef[] | undefined => {
  const files = isRecord(value) ? value.files : undefined;
  return Array.isArray(files) && files.length > 0 && files.every(isFileRef) ? files : undefined;
};

export const toSaveFilesZipRequest = (value: unknown): SaveFilesZipRequest => {
  const files = parseFileRefList(value);
  const readme = isRecord(value) ? value.readme : undefined;
  if (!files || !isOptionalReadme(readme)) throw new Error(INVALID_ZIP_REQUEST);
  return readme ? { files, readme } : { files };
};

const isOptionalReadme = (value: unknown): value is string | undefined =>
  value === undefined || (typeof value === 'string' && value.length <= MAX_README_LENGTH);

export const buildZipDialogOptions = (date: Date): SaveDialogOptions => ({
  title: 'Save selected files as ZIP',
  defaultPath: `codeprep-files-${formatTimestamp(date)}.zip`,
  filters: [{ name: 'ZIP Archives', extensions: ['zip'] }],
});

export const saveSelectedFilesZip = async (
  deps: FilesZipDependencies,
  request: SaveFilesZipRequest,
): Promise<SaveFilesZipResult> => {
  const { entries, skippedPaths } = await collectEntries(deps, request.files);
  if (entries.length === 0) throw new Error(NO_READABLE_FILES);
  const now = deps.now();
  const dialog = await deps.showSaveDialog(buildZipDialogOptions(now));
  if (dialog.canceled || !dialog.filePath) return { status: 'cancelled' };
  await deps.writeFile(dialog.filePath, createZipArchive(withReadme(entries, request.readme), now));
  return { status: 'saved', filePath: dialog.filePath, fileCount: entries.length, skippedPaths };
};

const withReadme = (entries: readonly ZipEntry[], readme: string | undefined): readonly ZipEntry[] => {
  if (!readme) return entries;
  const taken = entries.some(entry => entry.path === HANDOFF_README_NAME);
  const path = taken ? `_codeprep/${HANDOFF_README_NAME}` : HANDOFF_README_NAME;
  return [{ path, data: Buffer.from(readme, 'utf8') }, ...entries];
};

const collectEntries = async (deps: FilesZipDependencies, files: readonly FileRef[]): Promise<CollectedEntries> => {
  const projects = await deps.listProjects();
  const prefixes = projectPrefixes(projects, files);
  const entries: ZipEntry[] = [];
  const skippedPaths: string[] = [];
  for (const file of uniqueFiles(files)) {
    const project = projects.find(item => item.id === file.projectId);
    const data = project ? await deps.readFile(project, file.relativePath) : undefined;
    const path = withPrefix(prefixes.get(file.projectId), file.relativePath);
    if (data) entries.push({ path, data });
    else skippedPaths.push(path);
  }
  return { entries, skippedPaths };
};

const projectPrefixes = (projects: readonly Project[], files: readonly FileRef[]): ReadonlyMap<string, string> => {
  const ids = new Set(files.map(file => file.projectId));
  const used = projects.filter(project => ids.has(project.id));
  if (used.length < 2) return new Map();
  return new Map(used.map(project => [project.id, uniqueProjectName(project, used)]));
};

const uniqueProjectName = (project: Project, all: readonly Project[]): string =>
  all.filter(other => other.name === project.name).length > 1 ? `${project.name}-${project.id.slice(0, 8)}` : project.name;

const withPrefix = (prefix: string | undefined, relativePath: string): string => {
  const path = relativePath.replace(/\\/g, '/');
  return prefix ? `${prefix}/${path}` : path;
};

const uniqueFiles = (files: readonly FileRef[]): readonly FileRef[] => {
  const seen = new Set<string>();
  return files.filter(file => {
    const key = `${file.projectId}:${file.relativePath.replace(/\\/g, '/')}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value !== '';

const isFileRef = (value: unknown): value is FileRef =>
  isRecord(value) && isNonEmptyString(value.projectId) && isNonEmptyString(value.relativePath);
