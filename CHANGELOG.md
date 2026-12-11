# Changelog

All notable changes to `subagent-gate` are documented here.

## [0.1.0] - 2026-12-11 (Release Candidate, Pre-Publish)
### Added
- Zero-dependency PreToolUse policy gate (`gate`) with fail-open resilience, 10-minute loop breaker, `--dry-run`, and `--explain`.
- Bundled routing presets (`cheap`, `balanced`, `quality`), JSON schema validation (`check`), and staleness warnings.
- Keys-only capability probe and semver version gating (`probe`, `>= 2.1.292` or observed `effort` key) with lazy loading in `gate`.
- Offline transcript verifier (`verify`) detecting requested vs served mismatches and refusing symlinks/junctions.
- Honest decision and transcript report (`report`) preserving `null` for absent telemetry, plus pre-registered paired benchmark harness (`bench/tasks.json`, `bench/stats.mjs`).
- Safe diff-first installer (`init --apply --yes`) and sanitized diagnostic reporter (`doctor --report`).
- Ed25519-signed HTTPS update manifest verifier (`update`) with anti-downgrade, 256 KiB cap, and additive-only `--auto`.
- Dry-run config importer (`import`) for `better-model`, `subagent-tuner`, and `claude-code-router`.
- CI matrix, 40-char SHA workflow linter (`check-workflows`), duplicate-code detector (`dup-check`), and leak guard (`leak-guard`).

### Security Hardening (Phase E Audit)
- Removed environment override for Ed25519 public key in `update`.
- Added symlink refusal inside `writeJsonAtomic`, request timeout (`AbortSignal.timeout`) in `fetchManifest`, OSC escape stripping in `log`, and zero-width character stripping in `decide`.
