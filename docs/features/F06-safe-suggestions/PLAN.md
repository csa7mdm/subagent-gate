# F06: Safe Suggestions and Anti-False-Positive Guards

## Goal
Prevent false-positive denial storms and retry loops while giving users transparent `--explain` and safe first-week `--dry-run` rollout modes.

## Behaviour
- Extend `src/core/decide.mjs` and `src/cmd/gate.mjs`:
  - Write-intent keywords ALWAYS override read-only classification (e.g., "find the bug and fix it" -> `work`, allowed with `general-purpose`).
  - Policy `allowList` (matching `subagent_type` or description prefix/exact entries; no user-supplied regex to avoid ReDoS).
  - `--explain`: prints structured JSON explanation `{class, matchedReadKeywords, matchedWriteKeywords, allowListed, decision, reason}` without enforcing.
  - `--dry-run`: logs `would_deny` to JSONL log and outputs empty stdout (allows spawn) for low-risk first-week adoption.
  - Loop breaker: hashes `{tool_name, subagent_type, normalized_prompt_prefix}`; if the exact same denied signature repeats > 1 time within 10 minutes in the decision log, allow once with a logged warning (no retry storm).

## Files touched
- Primary owner: `test/fixtures/payloads/safe-suggestions-corpus.json`, `test/unit/decide-guards.test.mjs`, `test/adversarial/evasion.test.mjs`.
- Extends (owned by F01): `src/core/decide.mjs`, `src/cmd/gate.mjs`.

## Shared modules reused
- Shared Library Check: checked shared catalog; zero external/private code copied.
- Reuses `src/core/log.mjs` (recent-denial lookup), `src/core/routing.mjs`, `test/lib/harness.mjs` (fake clock for 10-minute loop breaker window).

## Inputs and outputs
- `subagent-gate gate --explain` -> `{"decision":"deny|allow","class":"read-only|work|design","matchedRead":[...],"matchedWrite":[...],"loopBroken":false,"reason":"..."}`.
- `subagent-gate gate --dry-run` -> stdout `""`, exit 0, log entry `{"event":"would_deny",...}`.

## Edge cases
- "find the bug and fix it" -> allowed (`work`); "search repo" + `general-purpose` -> denied once, allowed on repeat within 10 min; repeat after 10 min -> denied again; unicode homoglyphs / keyword stuffing / giant prompts (time-boxed < 50 ms, no regex backtracking).

## Tests per layer L1..L6
- L1: `test/unit/decide-guards.test.mjs` including mutation test (flipping each rule fails >= 1 test).
- L2: integration test for `--dry-run` and `--explain` flags.
- L4: `test/adversarial/evasion.test.mjs` populated from offline uncensored local model evasion runs in Phase E.
- L5: ReDoS 50 ms time-box test on 500 KiB adversarial strings.

## Acceptance commands
- Precondition: requires F00, F01, and F05 merged.
- `node --test test/unit/decide-guards.test.mjs test/adversarial/evasion.test.mjs` -> exit 0, mutation check proves every rule is covered.

## Out of scope
- ML/LLM-based classification inside the runtime hook (must stay pure deterministic < 80 ms).

## Depends on
- F00, F01, F05.

## Evidence to attach
- Unit + mutation test output; loop-breaker fake-clock trace; Phase E adversarial fixture log.
