/*
 * Copyright 2026 CodePrep Contributors
 */

/**
 * How a calling AI should write `task`. The same text is in the CLI help, the MCP tool
 * descriptions and docs/integration/agent-bootstrap.md.
 */
export const TASK_KEYWORD_GUIDANCE =
  'After the task text, append 3 to 8 English words or identifiers likely to appear in the code to change '
  + '(e.g. "候補の並び順を直す candidate ranking score sort"). '
  + 'Leave out general words such as code, fix or add, and do not repeat English already in the task.';
