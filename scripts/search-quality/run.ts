import { execFileSync, spawnSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import {
  createRepositoryContextContainer,
  type RepositoryContextContainer,
} from '../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { loadGoldenSet, type GoldenTask } from './goldenSet';
import { RANK_LIMIT, type TaskOutcome } from './metrics';
import { formatReport, type MeasurementEnvironment } from './report';

const git = (cwd: string, args: readonly string[]): string =>
  execFileSync('git', [...args], { cwd, encoding: 'utf8' }).trim();

async function readEnvironment(
  root: string,
  container: RepositoryContextContainer
): Promise<MeasurementEnvironment> {
  const index = await container.semanticStore.load(container.project.id);
  return {
    commit: git(root, ['rev-parse', 'HEAD']),
    uncommittedCount: git(root, ['status', '--porcelain']).split('\n').filter(Boolean).length,
    ripgrepAvailable: spawnSync('rg', ['--version']).status === 0,
    semanticEntryCount: index?.entries.length ?? 0,
  };
}

async function measure(
  container: RepositoryContextContainer,
  tasks: readonly GoldenTask[]
): Promise<readonly TaskOutcome[]> {
  const outcomes: TaskOutcome[] = [];
  for (const { id, task, expectedEntryPoints } of tasks) {
    const result = await container.prepareContextUseCase.execute({ task, maxCandidates: RANK_LIMIT });
    const candidates = result.candidates.map((c) => c.candidate.relativePath);
    outcomes.push({ id, expected: expectedEntryPoints, candidates });
  }
  return outcomes;
}

async function main(): Promise<void> {
  const startedAt = performance.now();
  const root = git(process.cwd(), ['rev-parse', '--show-toplevel']);
  const container = createRepositoryContextContainer(root);
  const environment = await readEnvironment(root, container);
  const outcomes = await measure(container, loadGoldenSet(root));
  console.log(formatReport(environment, outcomes));
  console.log(`\n実行時間: ${((performance.now() - startedAt) / 1000).toFixed(1)} 秒`);
  if (!environment.ripgrepAvailable) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error('測定に失敗しました:', error);
  process.exitCode = 1;
});
