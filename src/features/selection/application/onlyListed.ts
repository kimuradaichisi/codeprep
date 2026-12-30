/** The files a bulk selection may take: those the workspace listing (the one Select All uses) has. */
export type WorkspaceListing = { getAllFiles(): Promise<string[]> };

export async function onlyListed(paths: readonly string[], listing: WorkspaceListing): Promise<string[]> {
  const listed = new Set(await listing.getAllFiles());
  return paths.filter((path) => listed.has(path));
}
