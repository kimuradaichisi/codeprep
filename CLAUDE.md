@./AGENTS.md

## Claude Code: Model Routing (cost)
Choose the model by task type. The session model is set with `/model`; Agent subagents take a `model` argument.

| Role / task | Model |
|-------------|-------|
| Design, architecture, review judgments (BLOCKER / SHOULD FIX / DEFER) | opus |
| Implementation (dev), bounded local edits | sonnet |
| Testing (tester): test, lint, verify and gate runs, result triage | haiku |
| All other routine work: exploration, searches, command investigations, log summaries, mechanical collection or transcription | haiku |

- Standing request: delegate tester and routine work to a `haiku` subagent without asking each time.
- Implementation is done by `sonnet` (the session model, or a `sonnet` subagent). Do not spawn subagents for other purposes unless the user asks.
- A single trivial command or a read of one known file may be run directly; spawning costs more than it saves.
- Do not use opus to run tests or summarize command output.
- Do not use haiku for implementation, design decisions or final review judgments.
