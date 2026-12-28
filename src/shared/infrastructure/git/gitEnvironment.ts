/*
 * Copyright 2026 CodePrep Contributors
 */
import type { ConfigOverride } from './gitConfigEntries';

// Present in the config list only when git applies the GIT_CONFIG_* variables (Git 2.31 or later).
export const GUARD_KEY = 'codeprep.guard';

// Hook events that git can reach from commands that read a repository (Git 2.54 or later).
const HOOK_EVENTS = ['post-index-change', 'reference-transaction', 'pre-auto-gc'] as const;

/** Settings forced on every git command. `notADirectory` is a file, so no hook can exist below it. */
export const fixedOverrides = (notADirectory: string): readonly ConfigOverride[] => [
  [GUARD_KEY, '1'],
  ['core.fsmonitor', ''],
  ['core.hooksPath', `${notADirectory}/no-hooks`],
  ...HOOK_EVENTS.map((event): ConfigOverride => [`hook.${event}.enabled`, 'false']),
  ['log.showSignature', 'false'],
  ['maintenance.auto', 'false'],
  ['gc.auto', '0'],
];

/**
 * The same settings as "-c name=value" arguments, which releases before Git 2.31 also apply; none
 * of the names contains "=". The guard is left out: it has to show that the variables work.
 */
export const fixedArguments = (overrides: readonly ConfigOverride[]): readonly string[] =>
  overrides.filter(([key]) => key !== GUARD_KEY).flatMap(([key, value]) => ['-c', `${key}=${value}`]);

/**
 * Environment for git. Overrides travel as GIT_CONFIG_* variables because they accept any name
 * (`-c` splits at the first "=") and are inherited by the git processes started for submodules.
 */
export const gitEnvironment = (
  base: NodeJS.ProcessEnv,
  overrides: readonly ConfigOverride[],
  lazyFetch: boolean,
): NodeJS.ProcessEnv => ({
  ...base,
  ...configVariables(base.GIT_CONFIG_COUNT, overrides),
  GIT_OPTIONAL_LOCKS: '0',
  // GIT_ALLOW_PROTOCOL also covers releases that do not know GIT_NO_LAZY_FETCH.
  ...(lazyFetch ? {} : { GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none' }),
});

// Appends after the variables the user already has. An invalid count is left for git to report.
const configVariables = (count: string | undefined, overrides: readonly ConfigOverride[]): NodeJS.ProcessEnv => {
  if (count && !/^\d+$/.test(count)) return {};
  const start = Number(count ?? 0);
  const variables = overrides.flatMap(([key, value], index) => [
    [`GIT_CONFIG_KEY_${start + index}`, key],
    [`GIT_CONFIG_VALUE_${start + index}`, value],
  ]);
  return { ...Object.fromEntries(variables), GIT_CONFIG_COUNT: String(start + overrides.length) };
};
