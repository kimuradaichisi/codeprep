import { ENV_EXCLUDED_PATTERNS, KEY_EXCLUDED_PATTERNS, SAMPLE_ENV_NAMES } from './defaultExcludes';
import { GitignoreMatcher } from './GitignoreMatcher';

// Case is ignored on every OS: on Windows and macOS .ENV opens the same file as .env.
// The sample exception stays inside the .env rules, so it cannot bring back a key or an excluded folder.
const envFiles = new GitignoreMatcher(
  [...ENV_EXCLUDED_PATTERNS, ...SAMPLE_ENV_NAMES.map((name) => `!${name}`)],
  { ignoreCase: true }
);
const keyFiles = new GitignoreMatcher(KEY_EXCLUDED_PATTERNS, { ignoreCase: true });

/** .env and key files: their content is never given out, even when they are named. */
export const isSensitivePath = (relativePath: string): boolean =>
  envFiles.isIgnored(relativePath, false) || keyFiles.isIgnored(relativePath, false);

export const excludedFileMessage = (path: string): string => `File is excluded from repository analysis: ${path}`;
