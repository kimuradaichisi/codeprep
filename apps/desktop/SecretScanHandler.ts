import type { Project } from '../../src/features/repository-context/domain/Project';
import { detectSecretsInText, sensitiveFileRule } from '../../src/features/repository-context/domain/safety/SecretDetector';
import type { FileSecretFinding, ScanSecretsResponse } from './DesktopApi';
import { parseFileRefList } from './SelectedFilesZipSaver';

export type SecretScanDependencies = Readonly<{
  listProjects(): Promise<readonly Project[]>;
  readFile(project: Project, relativePath: string): Promise<Uint8Array | undefined>;
}>;

type FileRef = Readonly<{ projectId: string; relativePath: string }>;

export const MAX_SCAN_BYTES = 2 * 1024 * 1024;
const BINARY_PROBE_BYTES = 8192;

const isBinary = (data: Uint8Array): boolean => data.subarray(0, BINARY_PROBE_BYTES).includes(0);

const contentFindings = (file: FileRef, data: Uint8Array | undefined): readonly FileSecretFinding[] => {
  if (!data || data.length > MAX_SCAN_BYTES || isBinary(data)) return [];
  return detectSecretsInText(Buffer.from(data).toString('utf8')).map(finding => ({ ...file, rule: finding.rule, line: finding.line }));
};

const scanFile = async (deps: SecretScanDependencies, projects: readonly Project[], file: FileRef): Promise<readonly FileSecretFinding[]> => {
  const nameRule = sensitiveFileRule(file.relativePath);
  const byName = nameRule ? [{ ...file, rule: nameRule }] : [];
  const project = projects.find(item => item.id === file.projectId);
  const data = project ? await deps.readFile(project, file.relativePath) : undefined;
  return [...byName, ...contentFindings(file, data)];
};

export const handleScanFilesForSecrets = async (deps: SecretScanDependencies, value: unknown): Promise<ScanSecretsResponse> => {
  const files = parseFileRefList(value);
  if (!files) throw new Error('Invalid secret scan request.');
  const projects = await deps.listProjects();
  const results = await Promise.all(files.map(file => scanFile(deps, projects, file)));
  return { findings: results.flat() };
};
