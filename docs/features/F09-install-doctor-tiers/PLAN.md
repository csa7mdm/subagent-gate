# F09: Install, Doctor, Support Tiers, and Sanitized Report

## Goal
Make installation safe-by-default (print diff first), provide a clear `doctor` health check with sanitized issue reporting, and document honest OS support tiers.

## Behaviour
- `src/cmd/init.mjs`: prints the exact `settings.json` diff to wire the Claude Code `PreToolUse` (`Agent`) hook without modifying disk. `--apply` creates a timestamped backup and requires confirmation before writing.
- `src/cmd/doctor.mjs`: runs small independent checks (hook installed, Node >= 20, Claude Code version, policy age/staleness, caps present, log writable, effort-key seen). Each returns `{id, status:"pass|warn|fail", reason}`. Exits 1 on any `fail`, 0 otherwise.
- `doctor --report`: outputs a sanitized pasteable markdown block (`os`, `arch`, `node`, `ccVersion`, `keysSeen`, check results; ZERO paths, usernames, prompts, or env vars) plus an opt-in prefilled GitHub issue URL (never auto-sent).
- `docs/SUPPORT-TIERS.md`: defines Verified in CI / Community-verified / Wanted (never uses the word "untested"; uses "Help us verify").
- `docs/PRIVACY.md`: documents offline-first, keys-only probe, and sanitized report guarantees.
- `.github/ISSUE_TEMPLATE/verified-on.yml` and `bug.yml`: structured issue forms.

## Files touched
- Primary owner: `src/cmd/init.mjs`, `src/cmd/doctor.mjs`, `docs/SUPPORT-TIERS.md`, `docs/PRIVACY.md`, `.github/ISSUE_TEMPLATE/verified-on.yml`, `.github/ISSUE_TEMPLATE/bug.yml`, `test/unit/init-doctor.test.mjs`, `test/integration/doctor.test.mjs`.

## Shared modules reused
- Shared Library Check: checked shared catalog; zero external/private code copied (small check-item pass/fail/reason + single exit code pattern only).
- Reuses `src/core/platform.mjs`, `src/core/routing.mjs`, `src/core/caps.mjs`, `src/core/log.mjs`, `test/lib/harness.mjs`.

## Inputs and outputs
- `subagent-gate init [--apply] [--yes]` -> prints unified diff of `settings.json`.
- `subagent-gate doctor [--json] [--report]` -> check table/JSON or sanitized pasteable block; exit 0 or 1.

## Edge cases
- Missing `settings.json` (clean create diff); malformed `settings.json` (refuse `--apply`, exit 1); unknown Claude Code version (warn, not crash); username/home dir inside check reasons (scrubbed before `--report`).

## Tests per layer L1..L6
- L1: `test/unit/init-doctor.test.mjs` golden diff test for `init`, fixture environments for `doctor`.
- L2: `test/integration/doctor.test.mjs` spawns `init` and `doctor --report`.
- L5: privacy test grepping `doctor --report` for home dir, username, `C:\`, `/home/`, `/Users/`.

## Acceptance commands
- Precondition: requires F00, F01, F03, and F05 merged.
- `node --test test/unit/init-doctor.test.mjs test/integration/doctor.test.mjs` -> exit 0, privacy grep finds 0 matches, issue templates validate.

## Out of scope
- Auto-submitting reports over the network; auto-modifying `settings.json` without `--apply`.

## Depends on
- F00, F01, F03, F05.

## Evidence to attach
- Unit + integration test output; `init` golden diff; `doctor --report` privacy grep result.
