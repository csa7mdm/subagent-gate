# F08: Portability, CI Matrix, and Fail-Open Proofs

## Goal
Guarantee identical zero-shell behavior across Windows, Linux, macOS, and ARM on Node 20/22/24, with automated workflow validation and proven fail-open resilience.

## Behaviour
- Harden `src/core/platform.mjs` (owned by F00): CRLF/LF tolerance, Windows long paths (`\\?\` awareness where needed), no TTY assumptions, zero `.cmd`/`.sh` or shell-outs in runtime code.
- Finalize `.github/workflows/ci.yml`: 3-OS x ARM matrix (`windows-latest`, `ubuntu-latest`, `macos-latest`, `ubuntu-24.04-arm`) x Node `20`, `22`, `24`, top-level `permissions: read-all`, 40-char SHA pinned actions.
- `scripts/check-workflows.mjs`: built-in zero-dep YAML-subset linter verifying every `.github/workflows/*.yml` has `permissions: read-all`, 40-char SHA pins, and valid structure.
- Fail-open proof suite (`test/security/fail-open.test.mjs`): proves exit 0 + empty stdout under unreadable policy, corrupt caps, unwritable/full-disk log path, read-only home dir, and > 1 MiB stdin.

## Files touched
- Primary owner: `scripts/check-workflows.mjs`, `test/integration/portability.test.mjs`, `test/security/fail-open.test.mjs`, `test/security/security.test.mjs`.
- Updates: `.github/workflows/ci.yml` (skeleton from F00), `src/core/platform.mjs` (hardening).

## Shared modules reused
- Shared Library Check: checked shared catalog; zero external/private code copied.
- Reuses `src/core/platform.mjs`, `src/core/log.mjs`, `test/lib/harness.mjs`.

## Inputs and outputs
- `node scripts/check-workflows.mjs` -> JSON summary + exit 0 (exit 1 on unpinned action or missing `permissions: read-all`).
- Fail-open gate invocation -> stdout `""`, exit 0, stderr empty (error recorded only if log is writable).

## Edge cases
- Windows paths with spaces and CRLF config files; read-only `$HOME` / `%USERPROFILE%`; symlink/junction swap in log or transcript dir; non-TTY piped stdin; Node 20 vs 22 vs 24 API parity.

## Tests per layer L1..L6
- L1/L2: `test/integration/portability.test.mjs` executed on local Windows AND WSL2 Linux.
- L5: `test/security/fail-open.test.mjs` and `test/security/security.test.mjs` (path traversal, log injection, ReDoS 50 ms cap, prototype pollution, symlink swap, zero-network guard, zero-deps assertion).

## Acceptance commands
- Precondition: requires F00..F07 merged.
- `node --test test/integration/portability.test.mjs test/security/*.test.mjs` -> exit 0 on Windows and WSL2.
- `node scripts/check-workflows.mjs` -> exit 0.

## Out of scope
- Claiming macOS or ARM verified before GitHub Actions actually runs them (must be labeled UNVERIFIED locally).

## Depends on
- F00, F01, F02, F03, F04, F05, F06, F07.

## Evidence to attach
- Windows + WSL2 test run logs + exit codes; `check-workflows.mjs` output; explicit UNVERIFIED note for macOS/ARM.
