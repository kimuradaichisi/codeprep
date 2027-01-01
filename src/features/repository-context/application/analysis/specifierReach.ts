/*
 * Copyright 2026 CodePrep Contributors
 */
import type { RepositoryAnalysisPorts } from './analysisPorts';
import { entryPointsFor, type WorkspacePackageDto } from './WorkspacePackageResolver';

/** Whether the specifier, written in `fromFile`, means the target file. */
export type Reach = Readonly<{ specifier: string; fromFile: string; target: string }>;

const EXTENSIONS = ['.ts', '.tsx', '.d.ts', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'];
const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];

const stem = (path: string): string => path.replace(/\.(d\.)?[cm]?[jt]sx?$/i, '');

function resolveRelative(specifier: string, fromFile: string): string {
  const stack = fromFile.split('/').slice(0, -1);
  for (const part of specifier.split('/')) {
    if (part === '..') stack.pop();
    else if (part !== '.' && part !== '') stack.push(part);
  }
  return stack.join('/');
}

/** The folders that hold the file, the nearest first; each ends with `/`, and the root is empty. */
function foldersAbove(file: string): readonly string[] {
  const parts = file.split('/').slice(0, -1);
  return Array.from({ length: parts.length + 1 }, (_, i) => parts.slice(0, parts.length - i).map((p) => `${p}/`).join(''));
}

async function readText(ports: RepositoryAnalysisPorts, path: string): Promise<string | undefined> {
  try {
    const content = await ports.fileContentPort.read(ports.project, path);
    return typeof content === 'string' ? content : undefined;
  } catch {
    return undefined;
  }
}

function declares(manifest: string, name: string): boolean {
  try {
    const parsed = JSON.parse(manifest) as Record<string, unknown>;
    return DEPENDENCY_FIELDS.some((field) => Object.prototype.hasOwnProperty.call(parsed[field] ?? {}, name));
  } catch {
    return false;
  }
}

// `kit/fp` with `kit` in the dependencies is the installed package, not a folder of the repository.
async function isDependency(ports: RepositoryAnalysisPorts, { specifier, fromFile }: Reach): Promise<boolean> {
  const name = specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/');
  for (const folder of foldersAbove(fromFile)) {
    const manifest = await readText(ports, `${folder}package.json`);
    if (manifest && declares(manifest, name)) return true;
  }
  return false;
}

async function hasFile(ports: RepositoryAnalysisPorts, paths: readonly string[]): Promise<boolean> {
  for (const path of paths) {
    for (const extension of EXTENSIONS) {
      if ((await readText(ports, `${path}${extension}`)) !== undefined) return true;
    }
  }
  return false;
}

// A path written from a base folder, such as `src/a` with `baseUrl`. It needs a `/`, so that a
// dependency such as `zod` is not taken for a file of that name. The base folder is one that holds
// the importing file, and the nearest one that has such a file wins.
async function fromBaseFolder(ports: RepositoryAnalysisPorts, reach: Reach): Promise<boolean> {
  if (!reach.specifier.includes('/')) return false;
  const paths = [reach.specifier, `${reach.specifier}/index`];
  const folders = foldersAbove(reach.fromFile);
  const base = folders.findIndex((folder) => paths.some((path) => stem(reach.target) === `${folder}${path}`));
  if (base < 0 || (await isDependency(ports, reach))) return false;
  const nearer = folders.slice(0, base).flatMap((folder) => paths.map((path) => `${folder}${path}`));
  return !(await hasFile(ports, nearer));
}

// Stricter than for a line that names the symbol: a folder is its index file, not every file in it.
export async function reaches(
  ports: RepositoryAnalysisPorts, reach: Reach, packages: readonly WorkspacePackageDto[] = []
): Promise<boolean> {
  const { specifier, fromFile, target } = reach;
  if (specifier.startsWith('.')) {
    const resolved = stem(resolveRelative(specifier, fromFile));
    return stem(target) === resolved || stem(target) === (resolved ? `${resolved}/index` : 'index');
  }
  // A package of the repository wins over a folder that happens to have its name.
  const isPackage = packages.some((p) => specifier === p.name || specifier.startsWith(`${p.name}/`));
  return isPackage ? entryPointsFor(specifier, packages).includes(target) : fromBaseFolder(ports, reach);
}

/** Whether the specifier means one of the targets. */
export async function reachesAny(
  ports: RepositoryAnalysisPorts, specifier: string, fromFile: string,
  targets: readonly string[], packages: readonly WorkspacePackageDto[] = []
): Promise<boolean> {
  for (const target of targets) {
    if (await reaches(ports, { specifier, fromFile, target }, packages)) return true;
  }
  return false;
}
