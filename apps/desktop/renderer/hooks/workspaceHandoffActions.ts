import type { DesktopApi } from '../../DesktopApi';
import { buildHandoffParts } from '../../../../src/features/repository-context/domain/handoff/OutputSplitter';
import { requestTemplateText, type RequestKind } from '../../../../src/features/repository-context/domain/handoff/RequestTemplates';
import { copyOutput, desktopErrorMessage } from '../DesktopWorkflow';
import { CANCELLED_FOR_SECRETS, confirmSafeText, type ConfirmFn } from './handoffSafety';
import { update, type SetWorkspace, type WorkspaceState } from './workspaceState';

export const MIN_PART_TOKENS = 1000;

export const handoffParts = (state: Pick<WorkspaceState, 'requestText' | 'preview' | 'partTokenLimit'>): readonly string[] =>
  buildHandoffParts(state.requestText, state.preview.trim(), state.partTokenLimit);

export const copyPart = async (
  api: DesktopApi,
  set: SetWorkspace,
  state: WorkspaceState,
  index: number,
  confirm: ConfirmFn,
): Promise<void> => {
  const parts = handoffParts(state);
  const part = parts[index];
  if (!part) return update(set, { outputNotice: 'Generate output before copying.' });
  const label = `part ${index + 1}/${parts.length}`;
  if (!confirmSafeText(part, `copying ${label}`, confirm)) return update(set, { outputNotice: CANCELLED_FOR_SECRETS });
  try {
    await copyOutput(api, part);
    update(set, { outputNotice: `Copied ${label} to clipboard.` });
  } catch (error) {
    update(set, { outputNotice: desktopErrorMessage(error) });
  }
};

export const applyRequestKind = (set: SetWorkspace, kind: RequestKind): void =>
  update(set, { requestKind: kind, requestText: requestTemplateText(kind) });

export const applyPartTokenLimit = (set: SetWorkspace, value: number): void =>
  update(set, { partTokenLimit: Number.isFinite(value) ? Math.max(MIN_PART_TOKENS, Math.floor(value)) : MIN_PART_TOKENS });
