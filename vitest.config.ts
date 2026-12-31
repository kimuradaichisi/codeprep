import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';

// Many tests start ripgrep and git, so one worker per core makes single tests run for several times
// as long as alone, past their time limit. Fewer workers than cores keeps them well under it (#93).
const MAX_WORKERS = Math.max(1, Math.min(6, availableParallelism() - 1));

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'apps/**/*.test.ts', 'apps/**/*.test.tsx', 'evaluation/**/*.test.ts', 'scripts/**/*.test.ts'],
    exclude: ['out/**', 'node_modules/**', 'src/test/suite/**'],
    environment: 'node',
    maxWorkers: MAX_WORKERS,
  },
});
