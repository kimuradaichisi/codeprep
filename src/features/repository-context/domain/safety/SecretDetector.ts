export type SecretFinding = Readonly<{ rule: string; line?: number; path?: string }>;

type ContentRule = Readonly<{ id: string; pattern: RegExp }>;

const CONTENT_RULES: readonly ContentRule[] = [
  { id: 'private-key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { id: 'aws-access-key', pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { id: 'github-token', pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/ },
  { id: 'llm-api-key', pattern: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}/ },
  { id: 'google-api-key', pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { id: 'slack-token', pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { id: 'stripe-live-key', pattern: /\b[rs]k_live_[A-Za-z0-9]{16,}/ },
  { id: 'jwt', pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { id: 'url-credentials', pattern: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:[^\s@/]{3,}@[^\s/]+/i },
];

const ASSIGNMENT = /\b(?:password|passwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|private[_-]?key)\b["']?\s*[:=]\s*["']?([^\s"'`,;#)]{8,})/i;
const CODE_REFERENCE = /^(?:process\.env|os\.environ|import\.meta|env\(|getenv|\$\{|<|\{\{|this\.|self\.|config\.|settings\.)/i;
const PLACEHOLDER = /(?:your|example|changeme|placeholder|dummy|sample|xxxx|\*{3,}|<.+>|test)/i;

const SENSITIVE_FILE_RULES: readonly Readonly<{ id: string; pattern: RegExp }>[] = [
  { id: 'env-file', pattern: /^\.env(?:\.(?!example$|sample$|template$|dist$)[^/]+)?$/i },
  { id: 'key-file', pattern: /\.(?:pem|key|p12|pfx|keystore|jks)$/i },
  { id: 'ssh-key', pattern: /^id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?$/i },
  { id: 'credentials-file', pattern: /^(?:credentials(?:\.json)?|\.npmrc|\.pypirc|\.netrc|\.git-credentials|service-account.*\.json)$/i },
];

const FILE_HEADER = /^(?:## File: (.+)|[ \t]*<file path="([^"]+)">)\s*$/;

export const sensitiveFileRule = (path: string): string | undefined => {
  const base = path.replace(/\\/g, '/').split('/').at(-1) ?? path;
  return SENSITIVE_FILE_RULES.find(rule => rule.pattern.test(base))?.id;
};

const assignmentRule = (line: string): string | undefined => {
  const value = ASSIGNMENT.exec(line)?.[1];
  if (!value || CODE_REFERENCE.test(value) || PLACEHOLDER.test(value)) return undefined;
  return 'credential-assignment';
};

const lineRule = (line: string): string | undefined =>
  CONTENT_RULES.find(rule => rule.pattern.test(line))?.id ?? assignmentRule(line);

export const detectSecretsInText = (text: string): readonly SecretFinding[] =>
  text.split(/\r?\n/).flatMap((line, index) => {
    const rule = lineRule(line);
    return rule ? [{ rule, line: index + 1 }] : [];
  });

export const filesInOutput = (text: string): readonly string[] =>
  text.split(/\r?\n/).flatMap(line => {
    const match = FILE_HEADER.exec(line);
    return match ? [match[1] ?? match[2]] : [];
  });

export const scanOutputText = (text: string): readonly SecretFinding[] => [
  ...filesInOutput(text).flatMap(path => {
    const rule = sensitiveFileRule(path);
    return rule ? [{ rule, path }] : [];
  }),
  ...detectSecretsInText(text),
];

const describeOne = (finding: SecretFinding): string => {
  const where = [finding.path, finding.line === undefined ? undefined : `line ${finding.line}`].filter(Boolean).join(' ');
  return where ? `${finding.rule} (${where})` : finding.rule;
};

export const describeSecretFindings = (findings: readonly SecretFinding[], max = 8): string => {
  const shown = findings.slice(0, max).map(describeOne);
  const rest = findings.length > max ? [`…and ${findings.length - max} more`] : [];
  return [...shown, ...rest].join('\n');
};
