# F05: Tier Map, Presets, and Policy Merge

## Goal
Decouple routing rules from hardcoded model names via opaque tier aliases, ship 3 presets, support deterministic per-repo overrides, and warn on staleness without blocking.

## Behaviour
- `src/core/routing.mjs` loads and validates policy against `schemas/routing.schema.json`: maps `classes` (`read-only`, `work`, `design`) -> `tier` (`cheap`, `mid`, `top`) -> opaque model alias string.
- Never validates model names: any non-empty string in `tiers` or `tool_input.model` passes.
- Ships 3 presets: `presets/cheap.json`, `presets/balanced.json`, `presets/quality.json`.
- Deterministic merge precedence: bundled preset < user policy (`~/.config/subagent-gate/routing.json`) < per-repo override (`.subagent-gate.json`), where scalar keys override, `tiers`/`classes` shallow-merge per key, and `allowList` unions.
- Staleness check: flags `stale: true` if `age > maxAgeDays` or manifest version is newer; warns in `doctor` and denial note, NEVER blocks execution.

## Files touched
- Primary owner: `src/core/routing.mjs`, `presets/cheap.json`, `presets/balanced.json`, `presets/quality.json`, `schemas/routing.schema.json`, `test/unit/routing.test.mjs`.

## Shared modules reused
- Shared Library Check: checked shared catalog; zero external/private code copied.
- Reuses `src/core/platform.mjs`, `src/core/validate.mjs`, `test/lib/harness.mjs`.

## Inputs and outputs
- Policy JSON: `{"version":1,"verifiedAt":"YYYY-MM-DD","maxAgeDays":14,"tiers":{"cheap":"...","mid":"...","top":"..."},"classes":{...},"readOnlyKeywords":[...],"writeKeywords":[...],"allowList":[]}`.
- Output of `loadRouting(opts)`: `{policy, sources, stale, staleReason}`.

## Edge cases
- Unknown/future model name (allowed); stale `verifiedAt` (warns, still allows); missing user or repo file (falls back to bundled `balanced.json`); invalid JSON in repo override (fail-open + log); `__proto__` keys in override JSON (stripped/rejected).

## Tests per layer L1..L6
- L1: `test/unit/routing.test.mjs` tests all 3 presets against schema, merge precedence table, staleness boundary, unknown model name, prototype pollution attempt.
- L2: integration test with per-repo `.subagent-gate.json` override.
- L5: path traversal and prototype pollution tests.

## Acceptance commands
- Precondition: requires F00 and F01 merged.
- `node --test test/unit/routing.test.mjs` -> exit 0, all preset/merge/staleness cases pass.

## Out of scope
- Signed remote manifest fetching (F04); CLI policy lint command `check` (F10).

## Depends on
- F00, F01.

## Evidence to attach
- Unit test output; preset schema validation results.
