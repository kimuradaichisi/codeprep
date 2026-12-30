import { describe, expect, it } from 'vitest';
import { resolveAutoPackDecisionWithin } from '../../domain/discovery/AutoPackDecision';
import type { EntryPointCandidate } from '../../domain/discovery/EntryPointCandidate';
import { discoverJudgedCandidates, type JudgedDiscoveryPorts } from '../discovery/discoverJudgedCandidates';

const candidate = (index: number, score: number): EntryPointCandidate =>
  ({ projectId: 'p', relativePath: `src/f${index}.ts`, score, reasons: ['symbolLikeMatch'], matchedTerms: [] });

// The order is not the order of score: strong candidates can stand low in the list.
const ranked = (strong: readonly number[]) =>
  Array.from({ length: 20 }, (_, index) => candidate(index + 1, index === 0 || strong.includes(index + 1) ? 90 : 35));

const ports = (all: readonly EntryPointCandidate[]): JudgedDiscoveryPorts => ({
  projectId: 'p',
  discoverUseCase: {
    execute: async (input: { maxCandidates?: number }) =>
      ({ candidates: all.slice(0, input.maxCandidates), terms: [], warnings: [] }),
  } as unknown as JudgedDiscoveryPorts['discoverUseCase'],
  enrichUseCase: {
    execute: async (input: { candidates: readonly EntryPointCandidate[] }) =>
      input.candidates.map((c) => ({ candidate: c, evidence: [], supportScore: 30 })),
  } as unknown as JudgedDiscoveryPorts['enrichUseCase'],
});

const judge = async (all: readonly EntryPointCandidate[], maxCandidates: number) => {
  const { confidence, evaluated, candidates } = await discoverJudgedCandidates(ports(all), { task: 't', maxCandidates });
  return { confidence, decision: resolveAutoPackDecisionWithin(confidence, evaluated, candidates) };
};

describe('the number of candidates asked for', () => {
  it.each([
    ['a rival within the first ten', [7], 'low'],
    ['a rival below the tenth', [12], 'high'],
    ['no rival', [], 'high'],
  ])('does not change confidence or selection: %s', async (_, strong, level) => {
    const [five, ten, twenty] = await Promise.all([5, 10, 20].map((max) => judge(ranked(strong), max)));

    expect(five.confidence.level).toBe(level);
    expect(ten).toEqual(five);
    expect(twenty).toEqual(five);
  });
});
