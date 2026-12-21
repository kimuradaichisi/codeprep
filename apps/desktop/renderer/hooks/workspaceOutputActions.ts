// apps/desktop/renderer/hooks/workspaceOutputActions.ts
import type { DesktopApi } from '../../DesktopApi';
import { copyOutput, desktopErrorMessage, saveOutput as saveOutputWorkflow } from '../DesktopWorkflow';
import { selectedCandidates, fileCandidates } from './workspaceAnalysis';
import type { SetWorkspace, WorkspaceState } from './workspaceState';
import { update } from './workspaceState';
import { composeHandoff } from '../../../../src/features/repository-context/domain/handoff/OutputSplitter';
import { buildHandoffReadme } from '../../../../src/features/repository-context/domain/handoff/HandoffReadme';
import { CANCELLED_FOR_SECRETS, confirmSafe, confirmSafeText, scanSelectedFiles, type ConfirmFn } from './handoffSafety';

export const generate = async (api: DesktopApi, set: SetWorkspace, state: WorkspaceState): Promise<void> => {
  const candidates = selectedCandidates(state.candidates, state.selectedKeys);
  if (!candidates.length) return update(set, { outputNotice: 'Select at least one file.' });
  update(set, { isGenerating: true });
  try {
    const result = await api.generateOutput({
      candidates,
      format: state.format,
      maxFileSizeKB: 500,
      packMode: state.packMode,
      tokenLimit: state.tokenLimit,
      includeDependencies: state.includeDependencies,
      autoOptimize: state.autoOptimize,
      query: state.query,
      presetKind: state.presetKind,
    });
    update(set, { preview: result.preview, outputNotice: result.warning });
  } catch (error) {
    update(set, { outputNotice: desktopErrorMessage(error) });
  } finally {
    update(set, { isGenerating: false });
  }
};

export const copy = async (api: DesktopApi, set: SetWorkspace, state: WorkspaceState, confirm: ConfirmFn): Promise<void> => {
  const output = state.preview.trim();
  if (!output) return update(set, { outputNotice: 'Generate output before copying.' });
  const text = composeHandoff(state.requestText, output);
  if (!confirmSafeText(text, 'copying', confirm)) return update(set, { outputNotice: CANCELLED_FOR_SECRETS });
  try {
    await copyOutput(api, text);
    update(set, { outputNotice: 'Output copied to clipboard.' });
  } catch (error) {
    update(set, { outputNotice: desktopErrorMessage(error) });
  }
};

export const save = async (api: DesktopApi, set: SetWorkspace, state: WorkspaceState, confirm: ConfirmFn): Promise<void> => {
  const content = state.preview.trim();
  if (!content) return update(set, { outputNotice: 'Generate output before saving.' });
  const text = composeHandoff(state.requestText, state.preview);
  if (!confirmSafeText(text, 'saving', confirm)) return update(set, { outputNotice: CANCELLED_FOR_SECRETS });
  update(set, { isSaving: true });
  try {
    const result = await saveOutputWorkflow(api, { content: text, format: state.format });
    if (result.status === 'saved') update(set, { outputNotice: `Output saved: ${result.filePath}` });
  } catch (error) {
    update(set, { outputNotice: desktopErrorMessage(error) });
  } finally {
    update(set, { isSaving: false });
  }
};

export const saveZip = async (api: DesktopApi, set: SetWorkspace, state: WorkspaceState, confirm: ConfirmFn): Promise<void> => {
  const selected = selectedCandidates(state.candidates, state.selectedKeys);
  const files = selected.map(c => ({ projectId: c.projectId, relativePath: c.relativePath }));
  if (!files.length) return update(set, { outputNotice: 'Select at least one file.' });
  update(set, { isSaving: true });
  try {
    if (!confirmSafe(await scanSelectedFiles(api, files), 'saving the ZIP', confirm)) return update(set, { outputNotice: CANCELLED_FOR_SECRETS });
    const readme = state.includeZipReadme ? buildHandoffReadme(selected.map(c => ({ path: c.relativePath, size: c.size })), state.requestText) : undefined;
    const result = await api.saveFilesZip(readme ? { files, readme } : { files });
    if (result.status === 'saved') update(set, { outputNotice: zipSavedNotice(result.filePath, result.fileCount, result.skippedPaths) });
  } catch (error) {
    update(set, { outputNotice: desktopErrorMessage(error) });
  } finally {
    update(set, { isSaving: false });
  }
};

const zipSavedNotice = (filePath: string, fileCount: number, skipped: readonly string[]): string => {
  const base = `ZIP saved (${fileCount} files): ${filePath}`;
  return skipped.length ? `${base}\nSkipped (unreadable): ${skipped.join(', ')}` : base;
};

export const clearSearch = async (
  api: DesktopApi,
  set: SetWorkspace,
  projects: WorkspaceState['projects'],
  useGitignore?: boolean,
): Promise<void> => {
  try {
    const candidates = await fileCandidates(api, projects, useGitignore);
    update(set, { query: '', candidates, searchNotice: undefined });
  } catch (error) {
    update(set, { searchNotice: desktopErrorMessage(error) });
  }
};
