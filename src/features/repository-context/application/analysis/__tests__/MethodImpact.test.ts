/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, expect, it } from 'vitest';
import type { RepositoryAnalysisPorts } from '../analysisPorts';
import { AnalyzeImpactUseCase } from '../AnalyzeImpactUseCase';
import { findMethodLine, parseMethodTarget } from '../methodImpact';

const SERVICE = 'src/OrderService.ts';
const SOURCE = [
  'export class OrderService {',
  '  public async cancel(id: string) {',
  '    this.audit(id);',
  '  }',
  '  private audit(id: string) {}',
  '}',
].join('\n');

const BASE: Record<string, string> = {
  [SERVICE]: SOURCE,
  'src/direct.ts': "import { OrderService } from './OrderService';\nnew OrderService().cancel('1');",
  'src/classOnly.ts': "import { OrderService } from './OrderService';\nlet s: OrderService;",
  'src/viaPort.ts': "export const run = (port: Port) => port.cancel('1');",
  'src/similar.ts': 'export const run = (job: Job) => job.cancelAll();',
  'docs/guide.md': 'Call service.cancel(id).',
};

const portsFor = (files: Record<string, string>, failed = false): RepositoryAnalysisPorts => ({
  project: { id: 'p', name: 'p', rootPath: '/repo' },
  filesPort: { list: async () => Object.keys(files).map((relativePath) => ({ relativePath, size: 1 })) },
  fileContentPort: { canRead: async () => true, read: async (_p, path) => files[path] },
  ripgrep: {
    search: async (_project, query) => ({
      matches: Object.entries(files).flatMap(([relativePath, content]) => {
        const excerpts = content.split('\n').flatMap((line, i) =>
          new RegExp(query).test(line) ? [{ startLine: i + 1, endLine: i + 1, content: line }] : []
        );
        return excerpts.length ? [{ relativePath, excerpts }] : [];
      }),
      ...(failed ? { warning: { kind: 'rgFailure' as const, projectId: 'p', message: 'failed' } } : {}),
    }),
  },
});

const impact = (target: string, files = BASE, failed = false) =>
  new AnalyzeImpactUseCase(portsFor(files, failed)).execute({ targetType: 'symbol', target });

const scopeOf = (warnings: readonly string[]) => warnings.filter((w) => w.startsWith('ANALYSIS_SCOPE_LIMITED'));

describe('impact: symbol scope warning', () => {
  it('reports how many referencing files were not followed', async () => {
    const result = await impact('OrderService');

    expect(scopeOf(result.warnings)).toEqual([
      'ANALYSIS_SCOPE_LIMITED: Symbol impact covers direct references from other files only; uses inside the declaring file and dependents of the 2 referencing files were not searched. Run impact on those files, on the declaring file, or on the functions in them that use the symbol.',
    ]);
  });

  it('counts only a lower bound after a failed search', async () => {
    const result = await impact('OrderService', BASE, true);

    expect(scopeOf(result.warnings)[0]).toContain('the at least 2 referencing files');
  });

  it('warns even when no other file references the symbol', async () => {
    const result = await impact('OrderService', { [SERVICE]: SOURCE });

    expect(result.impactCandidates).toEqual([]);
    expect(scopeOf(result.warnings)).toEqual([
      'ANALYSIS_SCOPE_LIMITED: Symbol impact covers direct references from other files only, and none were found; uses inside the declaring file and their dependents were not searched. Run impact on the declaring file or on the functions in it that use the symbol.',
    ]);
  });

  it('does not claim that nothing was found after a failed search', async () => {
    const files = { [SERVICE]: SOURCE };
    const warning = scopeOf((await impact('OrderService', files, true)).warnings)[0];

    expect(warning).toContain('the search for them was incomplete');
    expect(warning).not.toContain('none were found');
  });

  it('has none for a file target', async () => {
    const file = await new AnalyzeImpactUseCase(portsFor(BASE)).execute({ targetType: 'file', target: SERVICE });

    expect(scopeOf(file.warnings)).toEqual([]);
  });
});

describe('impact: method target', () => {
  it('ranks class and method references above class-only and name-only ones', async () => {
    const result = await impact('OrderService.cancel');

    expect(result.target).toMatchObject({ name: 'OrderService.cancel', kind: 'method', path: SERVICE, location: { startLine: 2 } });
    expect(result.impactCandidates.map((c) => c.path)).toEqual(['src/direct.ts', 'src/classOnly.ts', 'src/viaPort.ts']);
    expect(scopeOf(result.warnings)[0]).toContain('matched by name');
  });

  it('warns about name matching even without any reference', async () => {
    const result = await impact('OrderService.cancel', { [SERVICE]: SOURCE });

    expect(scopeOf(result.warnings)[0]).toContain('none were found');
  });

  it('rejects a method the class does not declare', async () => {
    await expect(impact('OrderService.refund')).rejects.toMatchObject({ code: 'TARGET_NOT_FOUND' });
  });

  it('reports the candidates of a duplicated class name', async () => {
    const files = { ...BASE, 'src/other/OrderService.ts': SOURCE };

    await expect(impact('OrderService.cancel', files)).rejects.toMatchObject({ code: 'AMBIGUOUS_SYMBOL' });
  });

  it('suggests ClassName.methodName for a bare method name', async () => {
    await expect(impact('cancel')).rejects.toMatchObject({
      code: 'TARGET_NOT_FOUND',
      suggestedAction: expect.stringContaining('ClassName.methodName'),
    });
  });
});

describe('method declaration lookup', () => {
  const spec = (methodName: string) => ({ className: 'OrderService', methodName });

  it('ignores calls inside other methods', () => {
    expect(findMethodLine(SOURCE, spec('audit'))).toBe(5);
  });

  it('does not take a deeper line without a receiver for a declaration', () => {
    const content = 'class OrderService {\n  start() {\n    audit();\n    if (ready) {\n      stop();\n    }\n  }\n  stop() {}\n}';

    expect(findMethodLine(content, spec('audit'))).toBeUndefined();
    expect(findMethodLine(content, spec('if'))).toBeUndefined();
    expect(findMethodLine(content, spec('stop'))).toBe(8);
  });

  it.each([
    'export class OrderService extends Error {}',
    'class OrderService { stop() {} } // one line',
    'class OrderService\n  extends Base<{ a: 1 }> {};',
  ])('has no members after a class written on one line: %s', (declaration) => {
    expect(findMethodLine(`${declaration}\ngo();\n`, spec('go'))).toBeUndefined();
  });

  it('keeps the members when the header only has balanced braces', () => {
    const content = 'class OrderService<T = {}> {\n\n  go() {}\n}';

    expect(findMethodLine(content, spec('go'))).toBe(3);
  });

  it('does not treat names as regular expressions', () => {
    const content = 'class OrderService {\n  aXb() {}\n  a$b() {}\n}';

    expect(findMethodLine(content, spec('a$b'))).toBe(3);
    expect(parseMethodTarget('OrderService.a.b')).toBeUndefined();
    expect(parseMethodTarget('OrderService.(x)')).toBeUndefined();
  });
});
