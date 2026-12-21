import { describe, expect, it } from 'vitest';
import { describeSecretFindings, detectSecretsInText, filesInOutput, scanOutputText, sensitiveFileRule } from '../SecretDetector';

const fake = {
  aws: 'AKIA' + 'ABCDEFGHIJKLMNOP',
  github: 'ghp_' + 'a'.repeat(36),
  llm: 'sk-ant-' + 'b1C2d3E4'.repeat(5),
  google: 'AIza' + 'c'.repeat(35),
  slack: 'xoxb-' + '1234567890-abc',
  stripe: 'sk_live_' + 'd'.repeat(20),
  jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
};

describe('detectSecretsInText', () => {
  it.each([
    ['private-key', '-----BEGIN RSA PRIVATE KEY-----'],
    ['aws-access-key', `aws_key = "${fake.aws}"`],
    ['github-token', `token: ${fake.github}`],
    ['llm-api-key', `ANTHROPIC=${fake.llm}`],
    ['google-api-key', `key=${fake.google}`],
    ['slack-token', fake.slack],
    ['stripe-live-key', fake.stripe],
    ['jwt', `Authorization: Bearer ${fake.jwt}`],
    ['url-credentials', 'DATABASE_URL=postgres://admin:s3cretPass@db.internal:5432/app'],
    ['credential-assignment', 'password = "Tr0ub4dor&3xyz"'],
    ['credential-assignment', '"client_secret": "9f8e7d6c5b4a3210"'],
  ])('detects %s', (rule, line) => {
    expect(detectSecretsInText(`ok\n${line}\nok`)).toEqual([{ rule, line: 2 }]);
  });

  it.each([
    'const apiKey = process.env.API_KEY;',
    'password: string;',
    'api_key = "your-api-key-here"',
    'secret = "<SECRET>"',
    'const token = config.authToken;',
    'password = "changeme123"',
    'This mentions a password but assigns nothing.',
    'https://example.com/path?x=1',
  ])('ignores non-secrets: %s', line => {
    expect(detectSecretsInText(line)).toEqual([]);
  });
});

describe('sensitiveFileRule', () => {
  it.each([
    ['.env', 'env-file'], ['config/.env.production', 'env-file'], ['certs/server.pem', 'key-file'],
    ['home/id_rsa', 'ssh-key'], ['.npmrc', 'credentials-file'], ['keys/service-account-prod.json', 'credentials-file'],
  ])('%s is %s', (path, rule) => expect(sensitiveFileRule(path)).toBe(rule));

  it.each(['.env.example', '.env.sample', 'src/env.ts', 'README.md', 'keyboard.ts'])('%s is not sensitive', path => {
    expect(sensitiveFileRule(path)).toBeUndefined();
  });
});

describe('scanOutputText', () => {
  it('finds sensitive files from markdown and xml headers and secrets in content', () => {
    const output = ['## File: src/app.ts', 'x', '## File: .env', `KEY=${fake.aws}`, '  <file path="certs\\a.pem">'].join('\n');
    expect(filesInOutput(output)).toEqual(['src/app.ts', '.env', 'certs\\a.pem']);
    expect(scanOutputText(output)).toEqual([
      { rule: 'env-file', path: '.env' },
      { rule: 'key-file', path: 'certs\\a.pem' },
      { rule: 'aws-access-key', line: 4 },
    ]);
  });

  it('returns nothing for clean output', () => {
    expect(scanOutputText('## File: src/a.ts\nexport const a = 1;\n')).toEqual([]);
  });
});

describe('describeSecretFindings', () => {
  it('never includes the secret value and truncates long lists', () => {
    const findings = Array.from({ length: 10 }, (_, i) => ({ rule: 'jwt', line: i + 1 }));
    const text = describeSecretFindings([{ rule: 'env-file', path: '.env' }, ...findings], 3);
    expect(text).toBe('env-file (.env)\njwt (line 1)\njwt (line 2)\n…and 8 more');
  });
});
