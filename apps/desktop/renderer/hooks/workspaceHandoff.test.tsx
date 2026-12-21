// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { DesktopApi } from '../../DesktopApi';
import { createMockDesktopApi } from '../../testUtils/mockDesktopApi';
import type { DesktopWorkspace } from '../types';
import { useDesktopWorkspace } from './useDesktopWorkspace';
import type { ConfirmFn } from './handoffSafety';

const awsKey = 'AKIA' + 'ABCDEFGHIJKLMNOP';
const project = { id: 'p1', name: 'app', rootPath: 'C:/app' };
const candidates = [{ projectId: 'p1', relativePath: 'src/a.ts', reasons: ['rgMatch'] as const, excluded: false, score: 1, size: 40 }];
const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

const setup = async (preview: string, overrides: Partial<DesktopApi> = {}, confirm: ConfirmFn = vi.fn<ConfirmFn>(() => true)) => {
  const api = createMockDesktopApi({
    listProjects: vi.fn(async () => [project]),
    analyzeProjects: vi.fn(async () => ({ candidates, warnings: [] })),
    generateOutput: vi.fn(async () => ({ preview })),
    ...overrides,
  });
  const result: { current?: DesktopWorkspace } = {};
  const Probe = () => { result.current = useDesktopWorkspace(api, confirm); return null; };
  await act(async () => { createRoot(document.createElement('div')).render(<Probe />); await flush(); });
  await act(async () => { await result.current?.analyze('a'); });
  await act(async () => { await result.current?.generateOutput(); });
  return { api, result, confirm };
};

const section = (path: string, chars: number) => `## File: ${path}\n\`\`\`\n${'x'.repeat(chars)}\n\`\`\`\n`;

describe('handoff: request text', () => {
  it('fills the request from a template and prepends it when copying and saving', async () => {
    const { api, result } = await setup('## File: src/a.ts\ncode\n');
    await act(async () => { result.current?.outputPanel.setRequestKind('explain'); });
    expect(result.current?.outputPanel.requestText).toContain('全体構成');

    await act(async () => { result.current?.outputPanel.setRequestText('Explain it.'); });
    await act(async () => { await result.current?.copyOutput(); });
    expect(api.copyOutput).toHaveBeenCalledWith('Explain it.\n\n---\n\n## File: src/a.ts\ncode');

    await act(async () => { await result.current?.saveOutput(); });
    expect(api.saveOutput).toHaveBeenCalledWith({ content: 'Explain it.\n\n---\n\n## File: src/a.ts\ncode\n', format: 'markdown' });
  });
});

describe('handoff: secret guard', () => {
  it('asks before copying output that contains secrets and cancels when declined', async () => {
    const confirm = vi.fn<ConfirmFn>(() => false);
    const { api, result } = await setup(`## File: .env\nKEY=${awsKey}\n`, {}, confirm);
    await act(async () => { await result.current?.copyOutput(); });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(String(confirm.mock.calls[0]?.[0])).toContain('env-file (.env)');
    expect(String(confirm.mock.calls[0]?.[0])).not.toContain(awsKey);
    expect(api.copyOutput).not.toHaveBeenCalled();
    expect(result.current?.outputNotice).toMatch(/^Cancelled: possible secrets/);
  });

  it('continues when the user accepts and does not ask for clean output', async () => {
    const confirm = vi.fn<ConfirmFn>(() => true);
    const dirty = await setup(`KEY=${awsKey}\n`, {}, confirm);
    await act(async () => { await dirty.result.current?.copyOutput(); });
    expect(dirty.api.copyOutput).toHaveBeenCalled();

    const cleanConfirm = vi.fn<ConfirmFn>(() => true);
    const clean = await setup('## File: src/a.ts\nok\n', {}, cleanConfirm);
    await act(async () => { await clean.result.current?.copyOutput(); });
    expect(cleanConfirm).not.toHaveBeenCalled();
  });

  it('scans selected files before saving a ZIP and stops when declined', async () => {
    const scanFilesForSecrets = vi.fn(async () => ({ findings: [{ projectId: 'p1', relativePath: 'src/a.ts', rule: 'jwt', line: 3 }] }));
    const confirm = vi.fn<ConfirmFn>(() => false);
    const { api, result } = await setup('x', { scanFilesForSecrets }, confirm);
    await act(async () => { await result.current?.saveFilesZip(); });
    expect(scanFilesForSecrets).toHaveBeenCalledWith({ files: [{ projectId: 'p1', relativePath: 'src/a.ts' }] });
    expect(String(confirm.mock.calls[0]?.[0])).toContain('jwt (src/a.ts line 3)');
    expect(api.saveFilesZip).not.toHaveBeenCalled();
    expect(result.current?.isSaving).toBe(false);
  });
});

describe('handoff: ZIP README', () => {
  it('sends a README with the file list and request unless disabled', async () => {
    const { api, result } = await setup('x');
    await act(async () => { result.current?.outputPanel.setRequestText('Review please.'); });
    await act(async () => { await result.current?.saveFilesZip(); });
    const request = vi.mocked(api.saveFilesZip).mock.calls[0]?.[0];
    expect(request?.readme).toContain('## Request\n\nReview please.');
    expect(request?.readme).toContain('- src/a.ts (40 B)');

    await act(async () => { result.current?.outputPanel.setIncludeZipReadme(false); });
    await act(async () => { await result.current?.saveFilesZip(); });
    expect(vi.mocked(api.saveFilesZip).mock.calls[1]?.[0]).toEqual({ files: [{ projectId: 'p1', relativePath: 'src/a.ts' }] });
  });
});

describe('handoff: parts', () => {
  it('splits large output and copies each part with headers', async () => {
    const preview = `${section('a.ts', 3000)}${section('b.ts', 3000)}`;
    const { api, result } = await setup(preview);
    await act(async () => { result.current?.outputPanel.setPartTokenLimit(1000); });
    expect(result.current?.outputPanel.partTokenCounts).toHaveLength(2);

    await act(async () => { await result.current?.outputPanel.copyPart(1); });
    expect(String(vi.mocked(api.copyOutput).mock.calls[0]?.[0])).toMatch(/^\[Part 2\/2\]\n## File: b.ts/);
    expect(result.current?.outputNotice).toBe('Copied part 2/2 to clipboard.');
  });

  it('clamps the part size to a minimum', async () => {
    const { result } = await setup('x');
    await act(async () => { result.current?.outputPanel.setPartTokenLimit(10); });
    expect(result.current?.outputPanel.partTokenLimit).toBe(1000);
    await act(async () => { result.current?.outputPanel.setPartTokenLimit(Number.NaN); });
    expect(result.current?.outputPanel.partTokenLimit).toBe(1000);
  });

  it('reports when there is nothing to copy', async () => {
    const { result } = await setup('');
    await act(async () => { await result.current?.outputPanel.copyPart(0); });
    expect(result.current?.outputNotice).toBe('Generate output before copying.');
  });
});
