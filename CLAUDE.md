@./AGENTS.md

## Claude Code: Model Routing (cost)
Choose the model by task type. The session model is set with `/model`; Agent subagents take a `model` argument. Spawn subagents only when the user asks for them.

| Task | Model |
|------|-------|
| Design, architecture, review judgments (BLOCKER / SHOULD FIX / DEFER) | opus |
| Implementation, bounded local edits | sonnet |
| Exploration, test runs, lint/verify output triage, log summaries | haiku |

- Do not use opus to run tests or summarize command output.
- Do not use haiku for design decisions or final review judgments.
