/*
 * Copyright 2026 CodePrep Contributors
 */
const CODE = 'RESULTS_TRUNCATED';

/** A fixed cap applied to one source of relations before the result limit. */
export type SourceCap = Readonly<{
  label: string;
  found: number;
  used: number;
  /** True when only some of this source was searched, so that `found` is a lower bound. */
  sampled?: boolean;
}>;

export type CandidateCut = Readonly<{
  label: string;
  found: number;
  returned: number;
  limit: number;
  caps: readonly SourceCap[];
  /** True when only some of the sources were searched, so that `found` is a lower bound. */
  sampled?: boolean;
  /** False when a search failed, so that every found count is only a lower bound. */
  exact: boolean;
}>;

const counted = (count: number, exact: boolean): string => (exact ? `${count}` : `at least ${count}`);

function describeCaps(caps: readonly SourceCap[], exact: boolean): string {
  if (caps.length === 0) return '';
  const parts = caps.map((c) => `${c.label}: ${counted(c.found, exact && !c.sampled)} found, ${c.used} used`);
  return ` (${parts.join('; ')})`;
}

/** Warns when `related` or `impact` leaves out files that were found. */
export function candidateTruncationWarnings(cut: CandidateCut): readonly string[] {
  const caps = cut.caps.filter((c) => c.found > c.used);
  if (cut.found <= cut.returned && caps.length === 0) return [];
  const remedy = cut.returned >= cut.limit && cut.found > cut.returned ? ' Raise the limit to see more.' : '';
  const counts = `Returned ${cut.returned} of ${counted(cut.found, cut.exact && !cut.sampled)} ${cut.label}`;
  return [`${CODE}: ${counts}${describeCaps(caps, cut.exact)}.${remedy}`];
}

/** Warns when a list of `inspect`, whose size cannot be selected, leaves out files. */
export function fixedListWarnings(
  field: string,
  unit: string,
  count: Readonly<{ found: number; returned: number; exact: boolean }>
): readonly string[] {
  if (count.found <= count.returned) return [];
  const found = counted(count.found, count.exact);
  return [`${CODE}: ${field} includes ${count.returned} of ${found} ${unit} (fixed limit).`];
}

export function sampledIndirectWarnings(searched: number, eligible: number): readonly string[] {
  if (eligible <= searched) return [];
  return [
    `${CODE}: Indirect dependents were searched through only ${searched} of ${eligible} eligible referencing files; more may exist.`,
  ];
}
