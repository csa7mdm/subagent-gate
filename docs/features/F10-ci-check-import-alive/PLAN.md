# F10: CI Check, Competitor Import, Alive-Proof, and Guards

## Goal
Provide CI policy validation (`check`), safe dry-run migration (`import`), upstream release monitoring, Day-0 security/supply-chain workflows, and anti-duplication/leak guards.

## Behaviour
- `src/cmd/check.mjs`: validates any policy JSON file in CI (`subagent-gate check <file> [--json]`), outputs `{valid, problems:[]}`, exits 0 or 1.
- `src/cmd/import.mjs`: `import --from better-model|subagent-tuner|claude-code-router --input <path> --dry-run` maps confirmed public config formats to our policy schema and prints a diff (read-only on source; unknown format exits non-zero with clear message, never guesses).
- `scripts/dup-check.mjs`: zero-dep AST/token normalizer failing if any function body >= 6 non-blank lines appears twice across `src/`/`bin/` or if `process.platform`/`os.homedir` appears outside `src/core/platform.mjs`.
- `scripts/leak-guard.mjs`: zero-dep scanner failing on private paths, home directories, internal brain names, or em-dashes in docs.
- Workflows (40-char SHA pinned, `permissions: read-all`): `.github/workflows/release-watch.yml`, `.github/workflows/publish.yml` (provenance, disabled until secrets), `.github/workflows/scorecard.yml`, `.github/workflows/codeql.yml`.
- OSS docs: `docs/SECURITY.md` (with reporting address placeholder), `CHANGELOG.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `FOUNDER-QUEUE.md`.

## Files touched
- Primary owner: `src/cmd/check.mjs`, `src/cmd/import.mjs`, `scripts/dup-check.mjs`, `scripts/leak-guard.mjs`, `.github/workflows/release-watch.yml`, `.github/workflows/publish.yml`, `.github/workflows/scorecard.yml`, `.github/workflows/codeql.yml`, `docs/SECURITY.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `FOUNDER-QUEUE.md`, `test/unit/check-import.test.mjs`, `test/unit/guards.test.mjs`.

## Shared modules reused
- Shared Library Check: checked shared catalog; zero external/private code copied.
- Reuses `src/core/validate.mjs`, `src/core/routing.mjs`, `src/core/platform.mjs`, `test/lib/harness.mjs`.

## Inputs and outputs
- `subagent-gate check <policy.json> --json` -> `{"valid":true,"problems":[]}` (exit 0) or `{"valid":false,"problems":[...]}` (exit 1).
- `npm run dup-check` / `npm run leak-guard` -> exit 0 clean, exit 1 with file:line on violation.

## Edge cases
- Planted 6-line duplicate function -> `dup-check` exits 1; `os.homedir` outside `platform.mjs` -> `dup-check` exits 1; planted private path -> `leak-guard` exits 1; unknown import source -> clean error, exit 1.

## Tests per layer L1..L6
- L1/L2: `test/unit/check-import.test.mjs` (golden tests per tool + unknown format); `test/unit/guards.test.mjs` (planted duplicate & planted private path fail, clean repo passes).
- L5: `check-workflows.mjs` parses and validates all workflow files.

## Acceptance commands
- Precondition: requires F00, F03, F04, F05, F08, and F09 merged.
- `node --test test/unit/check-import.test.mjs test/unit/guards.test.mjs` -> exit 0.
- `npm run dup-check && npm run leak-guard && node scripts/check-workflows.mjs` -> all exit 0.

## Out of scope
- Publishing to npm, pushing to GitHub, creating secrets, or submitting awesome-list PRs (staged in `FOUNDER-QUEUE.md`).

## Depends on
- F00, F03, F04, F05, F08, F09.

## Evidence to attach
- Guard pass/fail proof on planted violations; import golden outputs; workflow linter pass.
