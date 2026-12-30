import { SENSITIVE_EXCLUDED_PATTERNS } from './defaultExcludes';
import { GitignoreMatcher } from './GitignoreMatcher';

// Case is ignored on every OS: on Windows and macOS .ENV opens the same file as .env.
const sensitive = new GitignoreMatcher(SENSITIVE_EXCLUDED_PATTERNS, { ignoreCase: true });

/** .env and key files: their content is never given out, even when they are named. */
export const isSensitivePath = (relativePath: string): boolean => sensitive.isIgnored(relativePath, false);

export const excludedFileMessage = (path: string): string => `File is excluded from repository analysis: ${path}`;
