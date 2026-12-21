import type { Project } from '../../src/features/repository-context/domain/Project';
import type { RelatedFilesDependencies } from './RelatedFilesHandler';

const createAnalysisContainer = async (root: string) => {
  const { createRepositoryContextContainer } = await import('../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer');
  return createRepositoryContextContainer(root, 'desktop-analysis');
};

export const createRelatedFilesDependencies = (listProjects: () => Promise<readonly Project[]>): RelatedFilesDependencies => ({
  listProjects,
  related: async (root, input) => (await createAnalysisContainer(root)).relatedUseCase.execute(input),
  impact: async (root, input) => (await createAnalysisContainer(root)).impactUseCase.execute(input),
});
