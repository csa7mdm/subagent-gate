# Build Log

## 2026-12-11: v0.1.0 Initial Public Release

- Shipped core `PreToolUse` policy gate (`gate`), capability probe (`probe`), offline transcript verifier (`verify`), local decision/token reporter (`report`), safe `init` / `doctor`, policy `check`, preview-only `import`, and Ed25519-signed `update`.
- Verified `66 / 66` automated tests on Windows 11 (Node 24) and WSL2 Linux (Node 20), plus `dup-check` (22 files, 0 errors), `leak-guard` (0 violations), and `check-workflows` (6 workflows, 0 errors).
- Completed adversarial evasion testing (caught and fixed zero-width character bypass in `src/core/decide.mjs`) and static security review (removed test pubkey env override, added symlink guard in `writeJsonAtomic`, added `AbortSignal.timeout(10000)` on update fetch, stripped OSC ANSI escapes in logs).
- Generated and pinned production Ed25519 public key in `src/core/manifest.mjs`.
- Applied Day-0 20/10 repository standard: root `SECURITY.md` with GitHub Advisory link + SLA, `.github/dependabot.yml`, `feature_request.yml`, `docs/ONE-PAGER.md`, `docs/wiki/INDEX.md`, and structured `README.md` with verified badges, Mermaid architecture diagram, and honest benchmark table.

### Open Engineering Items

- Reduce cold-start p95 latency below `80 ms` (currently `97.5 ms` Windows / `86.1 ms` WSL2 vs `81.1 ms` empty Node process).
- Collect `>= 30` paired benchmark tasks (`guard_off` vs `guard_on`) using `bench/tasks.json` and `bench/stats.mjs` before publishing any token-savings claim.
- Gather community verification reports on macOS and ARM runners via `.github/ISSUE_TEMPLATE/verified-on.yml`.
