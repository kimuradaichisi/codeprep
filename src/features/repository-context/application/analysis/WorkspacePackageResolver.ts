/*
 * Copyright 2026 CodePrep Contributors
 */
import type { RepositoryAnalysisPorts } from './analysisPorts';
import { toRepositoryRelativePosixPath } from '../../../../shared/path/pathNormalization';

export interface WorkspacePackageDto {
  readonly name: string;
  readonly dir: string;
  readonly packageJsonPath: string;
  readonly entryPoints: readonly string[];
  /** The entry files of `name/<key>`, for the subpaths that `exports` lists. */
  readonly subpathEntryPoints?: Readonly<Record<string, readonly string[]>>;
}

interface PackageJsonStructure {
  readonly name?: string;
  readonly main?: string;
  readonly module?: string;
  readonly types?: string;
  readonly exports?: unknown;
}

function normalizePosix(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
}

function extractExportsPaths(exportsField: unknown, dir: string): string[] {
  if (typeof exportsField === 'string') {
    return [normalizePosix(`${dir}/${exportsField}`)];
  }
  if (!exportsField || typeof exportsField !== 'object') {
    return [];
  }
  const rec = exportsField as Record<string, unknown>;
  const dot = rec['.'] ?? rec;
  if (typeof dot === 'string') {
    return [normalizePosix(`${dir}/${dot}`)];
  }
  if (dot && typeof dot === 'object') {
    const dotRec = dot as Record<string, unknown>;
    const target = dotRec.import ?? dotRec.default ?? dotRec.require ?? dotRec.types;
    if (typeof target === 'string') {
      return [normalizePosix(`${dir}/${target}`)];
    }
  }
  return [];
}

function resolveCandidateEntryPoints(pkgJson: PackageJsonStructure, dir: string): string[] {
  const candidates: string[] = [];
  if (pkgJson.exports) {
    candidates.push(...extractExportsPaths(pkgJson.exports, dir));
  }
  if (typeof pkgJson.module === 'string') candidates.push(normalizePosix(`${dir}/${pkgJson.module}`));
  if (typeof pkgJson.main === 'string') candidates.push(normalizePosix(`${dir}/${pkgJson.main}`));
  if (typeof pkgJson.types === 'string') candidates.push(normalizePosix(`${dir}/${pkgJson.types}`));

  // Common source entry conventions for development / monorepos
  candidates.push(
    normalizePosix(`${dir}/src/index.ts`),
    normalizePosix(`${dir}/src/index.tsx`),
    normalizePosix(`${dir}/src/index.js`),
    normalizePosix(`${dir}/index.ts`),
    normalizePosix(`${dir}/index.js`)
  );
  return Array.from(new Set(candidates));
}

function pathsIn(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  return value && typeof value === 'object' ? Object.values(value).flatMap(pathsIn) : [];
}

// Besides what `exports` names, which may be build output, the source files that have the subpath's name.
function subpathCandidates(sub: string, value: unknown, dir: string): string[] {
  const conventions = [`src/${sub}.ts`, `src/${sub}/index.ts`, `${sub}.ts`, `${sub}/index.ts`];
  return [...pathsIn(value), ...conventions].map((path) => normalizePosix(`${dir}/${normalizePosix(path)}`));
}

function resolveSubpaths(exportsField: unknown, dir: string, allFileSet: Set<string>): Record<string, readonly string[]> {
  if (!exportsField || typeof exportsField !== 'object') return {};
  const subpaths = Object.entries(exportsField).filter(([key]) => key.startsWith('./'));
  return Object.fromEntries(subpaths.map(([key, value]) =>
    [key.slice(2), filterExistingEntryPoints(subpathCandidates(key.slice(2), value, dir), allFileSet)]));
}

/** The entry files an import of `specifier` can reach, when it names one of the packages. */
export function entryPointsFor(specifier: string, packages: readonly WorkspacePackageDto[]): readonly string[] {
  // Two folders may carry the same package name, so every one of them counts.
  const named = packages.filter((p) => specifier === p.name || specifier.startsWith(`${p.name}/`));
  const sub = named.flatMap((p) => p.subpathEntryPoints?.[specifier.slice(p.name.length + 1)] ?? []);
  // A subpath that cannot be told apart keeps the entry points of the package.
  return sub.length > 0 ? sub : named.flatMap((p) => p.entryPoints);
}

function filterExistingEntryPoints(
  candidates: readonly string[],
  allFileSet: Set<string>
): string[] {
  const existing: string[] = [];
  for (const c of candidates) {
    if (allFileSet.has(c)) {
      existing.push(c);
      continue;
    }
    // Mapping build output (dist/lib) to src if not present
    const srcTs = c.replace(/^(?:.*\/)?(?:dist|lib)\/(.*)\.[a-z]+$/, 'src/$1.ts');
    if (allFileSet.has(srcTs)) {
      existing.push(srcTs);
    }
  }
  return Array.from(new Set(existing));
}

export class WorkspacePackageResolver {
  private cachedPackages: readonly WorkspacePackageDto[] | null = null;

  constructor(private readonly ports: RepositoryAnalysisPorts) {}

  public async getWorkspacePackages(): Promise<readonly WorkspacePackageDto[]> {
    if (this.cachedPackages) return this.cachedPackages;
    const allFiles = await this.ports.filesPort.list(this.ports.project);
    const allFileSet = new Set(
      allFiles.map((f) => toRepositoryRelativePosixPath(f.relativePath, this.ports.project.rootPath))
    );
    const pkgFiles = allFiles.filter((f) => f.relativePath.endsWith('package.json'));
    const packages: WorkspacePackageDto[] = [];

    for (const pf of pkgFiles) {
      const posix = toRepositoryRelativePosixPath(pf.relativePath, this.ports.project.rootPath);
      const dir = posix === 'package.json' ? '.' : posix.replace(/\/package\.json$/, '');
      try {
        const raw = await this.ports.fileContentPort.read(this.ports.project, posix);
        if (typeof raw !== 'string') continue;
        const parsed = JSON.parse(raw) as PackageJsonStructure;
        if (!parsed.name) continue;
        const candidates = resolveCandidateEntryPoints(parsed, dir);
        const entryPoints = filterExistingEntryPoints(candidates, allFileSet);
        const subpathEntryPoints = resolveSubpaths(parsed.exports, dir, allFileSet);
        packages.push({ name: parsed.name, dir, packageJsonPath: posix, entryPoints, subpathEntryPoints });
      } catch {
        continue;
      }
    }
    this.cachedPackages = Object.freeze(packages);
    return this.cachedPackages;
  }

  public findPackageForSpecifier(
    specifier: string,
    packages: readonly WorkspacePackageDto[]
  ): WorkspacePackageDto | null {
    for (const pkg of packages) {
      if (specifier === pkg.name || specifier.startsWith(`${pkg.name}/`)) {
        return pkg;
      }
    }
    return null;
  }
}
