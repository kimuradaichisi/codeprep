@./AGENTS.md

## Gemini: Model Routing (cost)
Choose the model by task type. Use the same split as Claude Code: the deciding work runs on the strongest model, bounded edits on a middle one, and mechanical work on the cheapest.

| Task | Model |
|------|-------|
| Design, architecture, review judgments (BLOCKER / SHOULD FIX / DEFER) | `gemini-4-carbon` |
| Implementation, bounded local edits | `gemini-3.8-flash` |
| Exploration, test runs, lint/verify output triage, log summaries | `gemini-3.5-flash-lite` |

- Do not use the Pro model to run tests or summarize command output.
- Do not use Flash-Lite for design decisions or final review judgments.
- Prefer deterministic tools (the harness commands in AGENTS.md §5 and §7) before model reasoning.
- Architecture and ambiguous specification decisions stay with the strongest model.
- Cheaper runs must not guess: if the evidence is insufficient, stop and escalate to the stronger model.
