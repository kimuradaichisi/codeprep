import type { Project } from '../../domain/Project';
import type { FileContentPort } from '../ports';

/** Reads each file once. A file that cannot be read is left without content. */
export const readPackContents = async (
  project: Project,
  paths: readonly string[],
  fileContent: FileContentPort,
): Promise<ReadonlyMap<string, string>> => {
  const contents = new Map<string, string>();
  for (const path of paths) {
    const content = await readOrSkip(project, path, fileContent);
    if (content !== undefined) contents.set(path, content);
  }
  return contents;
};

const readOrSkip = async (project: Project, path: string, fileContent: FileContentPort): Promise<string | undefined> => {
  try {
    return await fileContent.read(project, path);
  } catch {
    return undefined;
  }
};
