# F01: Hard Deny Gate and Exact Suggestion

## Goal
Enforce PreToolUse policy on Claude Code `Agent` tool calls: deny spawns missing required routing fields or using `general-purpose` for read-only work, with exact suggestions.

## Behaviour
- Pure `decide(payload, routing, caps, opts)` returns `{allow:true}` or `{allow:false, reason, suggestion:{model,effort,subagent_type}}`.
- Deny when `model` is missing; when `effort` is missing AND `caps.effortSupported` is true; when read-only task uses `general-purpose` or omits `subagent_type`.
- Never validates model names (any non-empty string passes).
- Parallel denial UX (bug #107044): denial reason explicitly includes `"spawn NOT started"` so parallel denials are not misread as done.
- Fail-open on any error (bad JSON, empty stdin, oversized stdin > 1 MiB, IO error): exit 0, empty stdout, log reason.
- Adapter `src/adapters/claude-code.mjs` translates stdin JSON to internal request and formats denial as Claude Code `PreToolUse` JSON.

## Files touched
- Primary owner: `src/core/decide.mjs`, `src/adapters/claude-code.mjs`, `src/adapters/README.md`, `src/cmd/gate.mjs`, `docs/ADAPTERS.md`, `test/fixtures/payloads/gate-corpus.json`, `test/unit/decide.test.mjs`, `test/integration/gate.test.mjs`.

## Shared modules reused
- Shared Library Check: checked shared catalog; zero external/private code copied.
- Reuses `src/core/platform.mjs`, `src/core/log.mjs`, `src/core/validate.mjs`, `test/lib/harness.mjs`.

## Inputs and outputs
- Stdin: `{"tool_name":"Agent","tool_input":{"prompt":"...","description":"...","model":"...","effort":"...","subagent_type":"..."}}`.
- Stdout (allow): empty string, exit 0.
- Stdout (deny): `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"subagent-gate: spawn NOT started ..."}}`, exit 0.

## Edge cases
- Unknown `tool_name` (allow); empty/malformed JSON (fail-open); > 1 MiB stdin (cap + fail-open); unknown new model string (allow); missing `tool_input` (fail-open: empty stdout, exit 0, log reason; covered in `gate-corpus.json`).

## Tests per layer L1..L6
- L1: `test/unit/decide.test.mjs` table-driven from `test/fixtures/payloads/gate-corpus.json`.
- L2: `test/integration/gate.test.mjs` spawns `bin/cli.mjs gate` with corpus stdin, measures cold-start p95 latency (< 80 ms target).
- L3/L4: feeds generated/evasion payloads in Phase E.
- L5: oversized stdin + fail-open tests.
- L6: real Claude Code hook invocation in Phase E.

## Acceptance commands
- Precondition: requires F00 merged.
- `node --test test/unit/decide.test.mjs test/integration/gate.test.mjs` -> exit 0, all corpus cases exact match, recorded p95 < 80 ms.

## Out of scope
- Loop breaker, `--dry-run`, `--explain`, allow-lists (F06); version-gated caps loading (F03); tier presets/merge (F05).

## Depends on
- F00.

## Evidence to attach
- Unit + integration test output, measured cold-start p50/p95 latency on Windows and WSL2.
