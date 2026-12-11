# F02: Verify Requested vs Served Transcripts

## Goal
Audit completed subagent transcripts offline and detect mismatches between requested `{model, effort}` in the decision log and actual served values (catching Claude Code #43869).

## Behaviour
- `src/core/transcript.mjs` locates `~/.claude/projects/<slug>/<session>/subagents/*.jsonl` via `platform.mjs` (or `--dir` override) and extracts served `model` and `effort` fields.
- `src/cmd/verify.mjs` joins decision log entries against transcript records, prints matches, mismatches, and unknown entries.
- Exits 1 if any mismatch is found; exits 0 when all verified entries match (or none mismatched).
- Missing, rotated, or truncated transcript lines report `"unknown"` (never guesses or fabricates).
- Works 100% offline. Docs include optional `SessionEnd` hook snippet (never auto-installed).

## Files touched
- Primary owner: `src/core/transcript.mjs`, `src/cmd/verify.mjs`, `test/fixtures/transcripts/` (match, mismatch, missing-field, truncated), `test/unit/transcript.test.mjs`, `test/integration/verify.test.mjs`, `test/e2e/claude-code.test.mjs`.

## Shared modules reused
- Shared Library Check: checked shared catalog; zero external/private code copied.
- Reuses `src/core/platform.mjs`, `src/core/log.mjs`, `test/lib/harness.mjs`.

## Inputs and outputs
- CLI: `subagent-gate verify [--dir <path>] [--log <path>] [--json]`.
- JSON output: `{"checked":N,"matched":N,"mismatched":N,"unknown":N,"items":[{"id":"...","requested":{"model":"...","effort":"..."},"served":{"model":"...","effort":null},"status":"match|mismatch|unknown"}]}`.

## Edge cases
- Truncated final JSONL line; missing `effort` or `model` field; empty transcript dir; symlink/junction swap in transcript dir (L5 security check); CRLF lines.

## Tests per layer L1..L6
- L1: `test/unit/transcript.test.mjs` with `match.jsonl`, `mismatch.jsonl`, `missing-field.jsonl`, `truncated.jsonl`.
- L2: `test/integration/verify.test.mjs` spawns `bin/cli.mjs verify` and asserts stdout + exit code (0 vs 1).
- L5: symlink/junction refusal test in `test/security/`.
- L6: `test/e2e/claude-code.test.mjs` parses a real subagent transcript when quota is available (else marked UNVERIFIED).

## Acceptance commands
- Precondition: requires F00 and F01 merged.
- `node --test test/unit/transcript.test.mjs test/integration/verify.test.mjs` -> exit 0, mismatch case returns exit 1.

## Out of scope
- Auto-installing `SessionEnd` hooks; sending telemetry over the network; cost estimation (F07).

## Depends on
- F00, F01.

## Evidence to attach
- Unit + integration test output; real transcript parse output from L6 e2e run (or explicit UNVERIFIED note).
