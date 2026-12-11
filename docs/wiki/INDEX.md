# Documentation Index

## Start Here

- [README](../README.md): Quickstart, architecture flow, honest numbers, and CLI reference.
- [One-Pager](ONE-PAGER.md): Concise problem, solution, and verified status summary.
- [Build Log](build-log.md): Chronological engineering milestones and open items.

## Operations & Guarantees

- [Privacy & Offline Guarantees](PRIVACY.md): What stays local, what `doctor --report` scrubs, and network boundaries.
- [Security Policy](../SECURITY.md): Private reporting links, SLA, Ed25519 verification, and fail-open invariants.
- [OS & Runtime Support Tiers](SUPPORT-TIERS.md): Verified platforms and how to submit a verification report.

## Engineering & Benchmarks

- [Paired Benchmark Protocol](../bench/README.md): How to run `>= 30` paired tasks and compute bootstrap 95% CI.
- [Adapter Contract](../src/adapters/README.md): How to add new agent runtimes without leaking tool-specific logic into `src/core/`.
- [Adapters Guide](ADAPTERS.md): Supported hook payload formats and schema notes.

## Feature Design Plans

- [F00 Foundation](features/F00-foundation/PLAN.md)
- [F01 Hard Deny Gate](features/F01-hard-deny-gate/PLAN.md)
- [F02 Verify Transcripts](features/F02-verify-transcripts/PLAN.md)
- [F03 Capability Probe](features/F03-capability-probe/PLAN.md)
- [F04 Signed Manifest](features/F04-signed-manifest/PLAN.md)
- [F05 Tier Map](features/F05-tier-map/PLAN.md)
- [F06 Safe Suggestions](features/F06-safe-suggestions/PLAN.md)
- [F07 Cost Report & Bench](features/F07-cost-report-bench/PLAN.md)
- [F08 Portability & Resilience](features/F08-portability-resilience/PLAN.md)
- [F09 Install, Doctor & Tiers](features/F09-install-doctor-tiers/PLAN.md)
- [F10 CI Check, Import & Alive](features/F10-ci-check-import-alive/PLAN.md)
