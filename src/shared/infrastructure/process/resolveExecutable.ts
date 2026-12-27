/*
 * Copyright 2026 CodePrep Contributors
 */
import { accessSync, constants, lstatSync, realpathSync, statSync } from 'node:fs';
import * as path from 'node:path';

export type ExecutableFs = Readonly<{
  isExecutable(file: string, platform: NodeJS.Platform): boolean;
  realPath(target: string): string;
}>;

export type ResolveOptions = Readonly<{
  env?: Readonly<Record<string, string | undefined>>;
  platform?: NodeJS.Platform;
  fs?: ExecutableFs;
}>;

type PathApi = typeof path.posix;

type Lookup = Readonly<{
  command: string;
  directory: string;
  directories: readonly string[];
  platform: NodeJS.Platform;
  api: PathApi;
}>;

// Extensions that can be started without a shell. .cmd / .bat need cmd.exe and are not candidates.
const WINDOWS_EXTENSIONS = ['.com', '.exe'] as const;
const WINDOWS_ABSOLUTE = /^(?:[a-z]:[\\/]|[\\/]{2}[^\\/]+[\\/]+[^\\/]+)/i;

/** True when the path means the same file whatever the working directory and current drive are. */
export const isFullyQualifiedPath = (value: string, platform: NodeJS.Platform = process.platform): boolean =>
  platform === 'win32' ? WINDOWS_ABSOLUTE.test(value) : value.startsWith('/');

// Successful lookups only. PATH and the working directory are part of the key.
const resolved = new Map<string, string>();

/**
 * Turns a bare command name into an absolute path found on PATH. The working directory, relative
 * PATH entries and anything located under the working directory are never used, so a file inside
 * the analyzed repository cannot take the place of a system command.
 * A command that already contains a path is returned unchanged.
 */
export const resolveExecutable = (command: string, workingDirectory: string, options: ResolveOptions = {}): string => {
  const { env = process.env, platform = process.platform, fs } = options;
  const api: PathApi = platform === 'win32' ? path.win32 : path.posix;
  if (command.includes('/') || command.includes(api.sep)) return command;
  const directories = searchDirectories(env, platform);
  const lookup: Lookup = { command, directory: api.resolve(workingDirectory), directories, platform, api };
  return fs ? search(lookup, fs) : searchOnce(lookup);
};

const searchOnce = (lookup: Lookup): string => {
  const key = JSON.stringify([lookup.command, lookup.directory, lookup.platform, lookup.directories]);
  const cached = resolved.get(key);
  if (cached && nodeExecutableFs.isExecutable(cached, lookup.platform)) return cached;
  const found = search(lookup, nodeExecutableFs);
  resolved.set(key, found);
  return found;
};

const search = ({ command, directory, directories, platform, api }: Lookup, fs: ExecutableFs): string => {
  const isUnderWorkingDirectory = underDirectory(directory, api, fs);
  const found = candidates(command, directories, platform, api)
    .find(file => fs.isExecutable(file, platform) && !isUnderWorkingDirectory(file));
  if (!found) throw notFoundError(command);
  return found;
};

const candidates = (command: string, directories: readonly string[], platform: NodeJS.Platform, api: PathApi) => {
  const names = executableNames(command, platform);
  return directories.flatMap(directory => names.map(name => api.join(directory, name)));
};

const executableNames = (command: string, platform: NodeJS.Platform): readonly string[] => {
  if (platform !== 'win32') return [command];
  const hasExtension = WINDOWS_EXTENSIONS.some(extension => command.toLowerCase().endsWith(extension));
  return hasExtension ? [command] : WINDOWS_EXTENSIONS.map(extension => `${command}${extension}`);
};

const searchDirectories = (env: NonNullable<ResolveOptions['env']>, platform: NodeJS.Platform): readonly string[] => {
  const isUsable = (entry: string): boolean => isFullyQualifiedPath(entry, platform);
  if (platform !== 'win32') return (env.PATH ?? '').split(':').filter(isUsable);
  const key = Object.keys(env).find(name => name.toUpperCase() === 'PATH');
  const entries = (key ? env[key] ?? '' : '').match(/(?:"[^"]*"|[^;"])+/g) ?? [];
  return entries.map(entry => entry.replace(/"/g, '')).filter(isUsable);
};

// Compares both the written and the real paths so that links and letter case do not hide a match.
const underDirectory = (directory: string, api: PathApi, fs: ExecutableFs) => {
  const roots = [directory, fs.realPath(directory)];
  const contains = (root: string, file: string): boolean => {
    const relative = api.relative(root, file);
    return relative !== '..' && !relative.startsWith(`..${api.sep}`) && !api.isAbsolute(relative);
  };
  return (file: string): boolean =>
    [file, fs.realPath(file)].some(form => roots.some(root => contains(root, form)));
};

const notFoundError = (command: string): Error =>
  Object.assign(new Error(`spawn ${command} ENOENT`), { code: 'ENOENT' });

const isExecutableFile = (file: string, platform: NodeJS.Platform): boolean => {
  try {
    if (!statSync(file).isFile()) return false;
    if (platform !== 'win32') accessSync(file, constants.X_OK);
    return true;
  } catch (error) {
    return platform === 'win32' && isUnreadableEntry(file, error);
  }
};

// Windows app execution aliases cannot be followed by stat, yet they can be started.
const isUnreadableEntry = (file: string, error: unknown): boolean => {
  if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
  try {
    return !lstatSync(file).isDirectory();
  } catch {
    return false;
  }
};

const realPath = (target: string): string => {
  try {
    return realpathSync.native(target);
  } catch {
    return target;
  }
};

export const nodeExecutableFs: ExecutableFs = { isExecutable: isExecutableFile, realPath };
