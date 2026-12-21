export type RequestKind = 'none' | 'bug' | 'review' | 'design' | 'explain';

export type RequestTemplate = Readonly<{ kind: RequestKind; label: string; text: string }>;

export const REQUEST_TEMPLATES: readonly RequestTemplate[] = [
  { kind: 'none', label: 'No request', text: '' },
  {
    kind: 'bug',
    label: 'Bug investigation / バグ調査',
    text: [
      '以下のコードについて、バグの原因を調べてください。',
      '',
      '【症状】',
      '【再現手順】',
      '【期待する動作】',
      '【エラーメッセージ / ログ】',
      '',
      '原因の候補を根拠となるファイル・行とともに挙げ、最小限の修正案を示してください。推測の場合はそう明記してください。',
    ].join('\n'),
  },
  {
    kind: 'review',
    label: 'Code review / コードレビュー',
    text: [
      '以下のコードをレビューしてください。',
      '',
      '【変更の目的】',
      '',
      '不具合・境界条件の漏れ・セキュリティ上の問題を優先し、重要度（高 / 中 / 低）とファイル・行を付けて指摘してください。好みの問題は分けて書いてください。',
    ].join('\n'),
  },
  {
    kind: 'design',
    label: 'Design consultation / 設計相談',
    text: [
      '以下のコードを前提に、設計を相談させてください。',
      '',
      '【やりたいこと】',
      '【制約】',
      '',
      '選択肢を 2〜3 個挙げ、それぞれの利点・欠点と、既存コードのどこを変えることになるかを示してください。',
    ].join('\n'),
  },
  {
    kind: 'explain',
    label: 'Explain code / コード解説',
    text: '以下のコードの全体構成と主要な処理の流れを説明してください。入口となるファイル・関数から順に、ファイル名を示しながら解説してください。',
  },
];

export const isRequestKind = (value: string): value is RequestKind =>
  REQUEST_TEMPLATES.some(template => template.kind === value);

export const requestTemplateText = (kind: RequestKind): string =>
  REQUEST_TEMPLATES.find(template => template.kind === kind)?.text ?? '';
