import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';
import { TASK_KEYWORD_GUIDANCE } from '../../../src/features/repository-context/application/contract/taskGuidance';
import { CONTEXT_PREPARE_COMMAND_SPEC } from '../../cli/catalog/commandCatalog';
import { discoverEntryPointsToolDefinition } from '../tools/discoverEntryPointsTool';
import { prepareContextToolDefinition } from '../tools/prepareContextTool';

const root = path.resolve(__dirname, '../../..');
const readDoc = (file: string): string => fs.readFileSync(path.join(root, file), 'utf8');

describe('task keyword guidance', () => {
  it('is in the description of task of both MCP tools', () => {
    expect(prepareContextToolDefinition.inputSchema.properties.task.description).toContain(TASK_KEYWORD_GUIDANCE);
    expect(discoverEntryPointsToolDefinition.inputSchema.properties.task.description).toContain(TASK_KEYWORD_GUIDANCE);
  });

  it('is in the CLI help of context prepare --task', () => {
    const option = CONTEXT_PREPARE_COMMAND_SPEC.options.find((o) => o.name === '--task');
    expect(option?.description).toContain(TASK_KEYWORD_GUIDANCE);
  });

  it.each(['docs/integration/agent-bootstrap.md', 'docs/reference/cli-reference.md'])('is in %s', (file) => {
    expect(readDoc(file)).toContain(TASK_KEYWORD_GUIDANCE);
  });
});
