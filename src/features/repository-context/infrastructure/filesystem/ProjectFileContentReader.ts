import { access, open, readFile, realpath, stat, type FileHandle } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import type { Project } from '../../domain/Project';

export const getProjectFileSize = async (
  project: Project,
  relativePath: string,
): Promise<number> => {
  const path = resolveProjectFile(project.rootPath, relativePath);
  if (!path) return 0;
  try { const s = await stat(path); return s.size; } catch { return 0; }
};

export const canReadProjectFile = async (
  project: Project,
  relativePath: string,
): Promise<boolean> => {
  const path = await resolveReadableProjectFile(project.rootPath, relativePath);
  if (!path) return false;
  try { await access(path); return true; } catch { return false; }
};

export const readProjectFile = async (
  project: Project,
  relativePath: string,
): Promise<string | undefined> => {
  const path = await resolveReadableProjectFile(project.rootPath, relativePath);
  if (!path) return undefined;
  try { return await readFile(path, 'utf8'); } catch { return undefined; }
};

export const readProjectFileBytes = async (
  project: Project,
  relativePath: string,
): Promise<Uint8Array | undefined> => {
  const path = await resolveReadableProjectFile(project.rootPath, relativePath);
  if (!path) return undefined;
  try { return await readFile(path); } catch { return undefined; }
};

export const readProjectFileHead = async (
  project: Project,
  relativePath: string,
  maxBytes: number,
): Promise<Uint8Array | undefined> => {
  const path = await resolveReadableProjectFile(project.rootPath, relativePath);
  if (!path) return undefined;
  try {
    const file = await open(path, 'r');
    try { return await readStart(file, maxBytes); } finally { await file.close(); }
  } catch { return undefined; }
};

const readStart = async (file: FileHandle, maxBytes: number): Promise<Uint8Array> => {
  const buffer = Buffer.alloc(Math.min((await file.stat()).size, maxBytes));
  let length = 0;
  while (length < buffer.length) {
    const { bytesRead } = await file.read(buffer, length, buffer.length - length, length);
    if (bytesRead === 0) break;
    length += bytesRead;
  }
  return buffer.subarray(0, length);
};

export const resolveProjectFile = (
  rootPath: string,
  relativePath: string,
): string | undefined => {
  const root = resolve(rootPath);
  const path = resolve(root, relativePath);
  const relation = relative(root, path);
  return relation.startsWith('..') || isAbsolute(relation) ? undefined : path;
};

const resolveReadableProjectFile = async (
  rootPath: string,
  relativePath: string,
): Promise<string | undefined> => {
  const path = resolveProjectFile(rootPath, relativePath);
  if (!path) return undefined;
  try { return containedPath(await realpath(rootPath), await realpath(path)); }
  catch { return undefined; }
};

const containedPath = (root: string, path: string): string | undefined => {
  const relation = relative(root, path);
  return relation.startsWith('..') || isAbsolute(relation) ? undefined : path;
};
