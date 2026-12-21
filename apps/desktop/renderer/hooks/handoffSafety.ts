import type { DesktopApi, ScanSecretsResponse } from '../../DesktopApi';
import {
  describeSecretFindings,
  scanOutputText,
  type SecretFinding,
} from '../../../../src/features/repository-context/domain/safety/SecretDetector';

export type ConfirmFn = (message: string) => boolean;

export const browserConfirm: ConfirmFn = message =>
  typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(message) : false;

export const confirmSafe = (findings: readonly SecretFinding[], action: string, confirm: ConfirmFn): boolean =>
  findings.length === 0
  || confirm(`Possible secrets were found before ${action}:\n\n${describeSecretFindings(findings)}\n\nContinue anyway?`);

export const confirmSafeText = (text: string, action: string, confirm: ConfirmFn): boolean =>
  confirmSafe(scanOutputText(text), action, confirm);

export const toSecretFindings = (response: ScanSecretsResponse): readonly SecretFinding[] =>
  response.findings.map(finding => ({ rule: finding.rule, line: finding.line, path: finding.relativePath }));

export const scanSelectedFiles = async (
  api: DesktopApi,
  files: readonly Readonly<{ projectId: string; relativePath: string }>[],
): Promise<readonly SecretFinding[]> => toSecretFindings(await api.scanFilesForSecrets({ files }));

export const CANCELLED_FOR_SECRETS = 'Cancelled: possible secrets were found. Remove those files or values and try again.';
