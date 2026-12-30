export const rgJsonWithDuplicateMatches = [
  '{"type":"begin","data":{"path":{"text":"src/app.ts"}}}',
  '{"type":"match","data":{"path":{"text":"src/app.ts"}}}',
  '{"type":"match","data":{"path":{"text":"src/app.ts"}}}',
  '{"type":"match","data":{"path":{"text":"README.md"}}}',
].join('\n');

export const rgJsonWithDiagnosticLine = [
  'rg: ./node_modules/cache: Permission denied',
  '{"type":"match","data":{"path":{"text":"src/app.ts"}}}',
  'not-json',
  '{"type":"match","data":{"path":{"text":"README.md"}}}',
].join('\n');

// status --porcelain -z: a rename is the new name followed by the old one.
export const gitStatusOutput = [' M src/app.ts', 'R  src/new.ts', 'old.ts', '?? README.md', ''].join('\0');

export const gitLogOutput = ['src/app.ts', '', 'README.md', 'src/app.ts'].join('\n');

export const gitStatusSingleOutput = ' M src/app.ts\0';

export const gitLogSingleOutput = 'README.md\n';

export const gitFailureOutput = 'fatal';

export const gitEmptyOutput = '';

