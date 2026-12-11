# F03: Capability Probe and Version Gating

## Goal
Detect which `tool_input` keys the installed Claude Code version supports and gate `effort` enforcement cleanly without false denials on older or unknown versions.

## Behaviour
- `src/core/caps.mjs` owns semver comparison (single source of truth), `capabilities.json` load/save, and `isEffortEnforced(caps)`.
- `src/cmd/probe.mjs` reads PreToolUse stdin and records ONLY raw `tool_input` KEYS (never values) into `capabilities.json`: `{ccVersion, os, keysSeen, effortSupported, firstSeen}`.
- Version gating rule: enforce `effort` ONLY if `semverGte(ccVersion, "2.1.292")` OR `"effort"` is in `keysSeen`. Unknown/garbage version -> fail-soft (do not enforce `effort`), flagged in `doctor`.
- `.github/workflows/probe.yml`: scheduled workflow (disabled by default via manual/guard until founder adds secrets in `FOUNDER-QUEUE.md`) to probe latest Claude Code and open an issue if `keysSeen` changes.

## Files touched
- Primary owner: `src/core/caps.mjs`, `src/cmd/probe.mjs`, `schemas/caps.schema.json`, `.github/workflows/probe.yml`, `test/unit/caps.test.mjs`, `test/integration/probe.test.mjs`.

## Shared modules reused
- Shared Library Check: checked shared catalog; zero external/private code copied.
- Reuses `src/core/platform.mjs`, `src/core/validate.mjs`, `test/lib/harness.mjs`.

## Inputs and outputs
- Stdin to `probe`: Claude Code PreToolUse JSON payload.
- Written `capabilities.json`: `{"ccVersion":"2.1.292","os":"win32","keysSeen":["description","effort","model","prompt","subagent_type"],"effortSupported":true,"firstSeen":"..."}`.

## Edge cases
- Version `2.1.291` (no effort enforce); `2.1.292` (enforce); `unknown`/empty/garbage version string (fail-soft); nested objects in `tool_input` (only top-level keys recorded, zero values leaked); corrupt `capabilities.json` (fail-soft).

## Tests per layer L1..L6
- L1: `test/unit/caps.test.mjs` version matrix (`2.1.291`, `2.1.292`, `2.2.0`, `unknown`, `garbage`, `effort` key override).
- L2: `test/integration/probe.test.mjs` runs `bin/cli.mjs probe` with secret canary values in `prompt`/`description` and asserts zero canary bytes in `capabilities.json`.
- L5: keys-only privacy assertion + corrupt caps fail-open.

## Acceptance commands
- Precondition: requires F00 and F01 merged.
- `node --test test/unit/caps.test.mjs test/integration/probe.test.mjs` -> exit 0, version matrix and keys-only privacy pass.

## Out of scope
- Auto-enabling scheduled CI probe without founder secrets; validating model names.

## Depends on
- F00, F01.

## Evidence to attach
- Unit + integration test output; privacy canary grep result; workflow YAML syntax check.
