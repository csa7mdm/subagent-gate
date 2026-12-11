# Golden Payload Corpus

Shared JSON fixtures consumed by unit (L1), integration (L2), local-model (L3), and adversarial (L4) tests.
- `gate-corpus.json` (F01): core PreToolUse allow, deny, malformed, unknown tool, missing `tool_input`, and model-name pass-through cases.
- `safe-suggestions-corpus.json` (F06): write-intent override, allow-list, dry-run, explain, and loop-breaker cases.
