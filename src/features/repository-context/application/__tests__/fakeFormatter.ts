import type { ContextFormatterPort } from '../ports';

/** Deterministic stand-in for the markdown formatter. */
export const fakeFormatter: ContextFormatterPort = {
  format: ({ files }) => files.map((f) => `## File: ${f.relativePath}\n${f.content}\n`).join(''),
};
