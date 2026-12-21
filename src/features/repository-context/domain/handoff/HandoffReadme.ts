import { generateTree } from '../../../../utils/treeGenerator';

export type HandoffFile = Readonly<{ path: string; size?: number }>;

export const HANDOFF_README_NAME = 'README_FOR_LLM.md';

const formatSize = (size: number | undefined): string => {
  if (size === undefined) return '';
  return size < 1024 ? ` (${size} B)` : ` (${(size / 1024).toFixed(1)} KB)`;
};

export const buildHandoffReadme = (files: readonly HandoffFile[], request: string): string => {
  const paths = files.map(file => file.path.replace(/\\/g, '/'));
  const sections = [
    '# Context for LLM',
    request.trim() ? `## Request\n\n${request.trim()}` : '',
    `## Files (${files.length})\n\n${files.map((file, i) => `- ${paths[i]}${formatSize(file.size)}`).join('\n')}`,
    `## Directory structure\n\n\`\`\`\n${generateTree([...paths])}\`\`\``,
    'All files in this archive are original source files from the repository, kept in their folder layout.',
  ];
  return `${sections.filter(Boolean).join('\n\n')}\n`;
};
