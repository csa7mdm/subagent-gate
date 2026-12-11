# Agent Adapters

`subagent-gate` v0.1 supports **Claude Code** via its `PreToolUse` hook (`matcher: "Agent"`).

## Claude Code (`src/adapters/claude-code.mjs`)
- **Input**: JSON on stdin with `tool_name` and `tool_input` (`prompt`, `description`, `subagent_type`, `model`, `effort`).
- **Output on allow / fail-open**: empty stdout, exit code `0`.
- **Output on deny**: JSON on stdout with `hookSpecificOutput.hookEventName = "PreToolUse"`, `permissionDecision = "deny"`, and `permissionDecisionReason` containing `"spawn NOT started"`, exit code `0`.

## Adding Another Agent
See `src/adapters/README.md` for the two-function adapter contract (`parseHookInput` and `formatHookOutput`). Adapters must remain zero-dependency ESM modules and must never shell out.
