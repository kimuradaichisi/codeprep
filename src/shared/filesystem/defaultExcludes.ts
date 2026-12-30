// src/shared/filesystem/defaultExcludes.ts

export const DEFAULT_EXCLUDED_DIR_NAMES = Object.freeze([
  '.git',
  'node_modules',
  'dist',
  'out',
  '.next',
  'build',
  '.venv',
  'venv',
  'coverage',
  '.mypy_cache',
  '.pytest_cache',
  '.ruff_cache',
  '.turbo',
  '.nuxt',
  '.cache',
  '.codeprep',
  'codeprep-output',
] as const);

/** .env and every .env.* file. */
export const ENV_EXCLUDED_PATTERNS = Object.freeze(['.env', '.env.*'] as const);

/** Samples carry no secret: they stay, although they match .env.* */
export const SAMPLE_ENV_NAMES = Object.freeze(['.env.example', '.env.sample', '.env.template'] as const);

export const KEY_EXCLUDED_PATTERNS = Object.freeze([
  '*.pem',
  '*.key',
  '*.p12',
  '*.pfx',
  '*.jks',
  '*.keystore',
  'id_rsa',
  'id_ecdsa',
  'id_ed25519',
] as const);

/** What isSensitivePath leaves out, without the sample exception. */
export const SENSITIVE_EXCLUDED_PATTERNS = Object.freeze([...ENV_EXCLUDED_PATTERNS, ...KEY_EXCLUDED_PATTERNS]);

/** Folders only. Sensitive files are judged by isSensitivePath, which ignores case and keeps the samples. */
export const DEFAULT_EXCLUDED_PATTERNS = Object.freeze(DEFAULT_EXCLUDED_DIR_NAMES.map((name) => `${name}/`));
