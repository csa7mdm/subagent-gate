# F00: Foundation

## Goal
Scaffold the zero-dependency ESM Node >= 20 repository, shared core primitives, test harness, golden corpus skeleton, CI skeleton, and MIT license.

## Behaviour
- `package.json`: `"type": "module"`, `"bin": { "subagent-gate": "bin/cli.mjs" }`, `engines.node >= 20`, zero `dependencies` or `devDependencies`.
- `bin/cli.mjs`: arg dispatch ONLY (`gate|verify|probe|init|doctor|report|check|import|update`), zero business logic.
- `src/core/platform.mjs`: sole owner of `process.platform`, `os.homedir()`, config/cache/transcript paths, and `fileURLToPath(import.meta.url)`.
- `src/core/validate.mjs`: tiny JSON Schema subset validator shared by all loaders; single JSON read/write helper (BOM-tolerant).
- `src/core/log.mjs`: append-only JSONL decision log, async/sync read iterator, size cap + rotation, ANSI/newline sanitization.
- `test/lib/harness.mjs`: shared temp dirs, payload builders, fake transcripts, fake clock, CLI spawn helper.

## Files touched
- Primary owner: `package.json`, `bin/cli.mjs`, `src/core/platform.mjs`, `src/core/validate.mjs`, `src/core/log.mjs`, `test/lib/harness.mjs`, `test/fixtures/payloads/README.md`, `test/unit/foundation.test.mjs`, `.github/workflows/ci.yml`, `LICENSE`, `README.md`.

## Shared modules reused
- Shared Library Check: checked shared catalog; zero external/private code copied (zero-dep public OSS rule).
- New shared code justified: `platform.mjs`, `validate.mjs`, `log.mjs` are the single-source primitives enforcing the zero-duplication rule across all commands.

## Inputs and outputs
- CLI unknown cmd -> stderr JSON `{"error":"unknown_command","cmd":"..."}`, exit 2.
- `log.append(entry)` -> single-line UTF-8 JSONL record `{ts,event,...}\n`.

## Edge cases
- BOM-prefixed JSON files; CRLF line endings; paths with spaces (resolved via `fileURLToPath`); log dir missing (auto-create or fail-open).

## Tests per layer L1..L6
- L1: `test/unit/foundation.test.mjs` (platform paths, validate schema subset, log append/rotate/sanitize, zero-deps assertion).
- L2: `test/integration/` (skeleton dir + `bin/cli.mjs --help` spawn check).
- L3..L6: N/A (harness/corpus skeletons only).

## Acceptance commands
- `node --test` -> exits 0, foundation unit tests pass on Windows and WSL2.
- `npm run dup-check` (stub) -> exits 0, confirms `process.platform`/`os.homedir` only in `src/core/platform.mjs`.

## Out of scope
- Any policy evaluation, hook formatting, network IO, or command implementation beyond arg dispatch.

## Depends on
- None (root of DAG).

## Evidence to attach
- `node --test` output + exit code on Windows and WSL2; `package.json` zero-deps check.
