# Adapter Contract

In v0.1, `subagent-gate` officially supports **Claude Code** only (`src/adapters/claude-code.mjs`).
Other coding agents are NOT claimed as supported in v0.1.

## Contract for Future Adapters
Each adapter file under `src/adapters/<agent>.mjs` must stay pure and export two functions:
1. `parseHookInput(rawStdin)` -> `{ ok: true, payload: { tool_name, tool_input } } | { ok: false, reason }`
   - Must enforce the 1 MiB stdin limit and fail-open on empty or malformed JSON.
2. `formatHookOutput(decision)` -> `string`
   - Returns `""` when `decision.allow === true`.
   - Returns the agent-native deny payload when `decision.allow === false`.

Core policy logic MUST stay in `src/core/decide.mjs` and never import agent-specific adapters.
