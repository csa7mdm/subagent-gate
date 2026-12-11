# subagent-gate: One-Pager

## Problem

When Claude Code spawns a subagent without explicit `model` or `effort` parameters, the child inherits the parent session's frontier model and highest thinking budget even for trivial read-only searches or file listings. Teams and solo developers pay silently for over-provisioned subagents and have no offline way to verify whether requested models actually ran.

## Solution

`subagent-gate` is a zero-dependency Node.js (`>= 20`) ESM `PreToolUse` policy gate and offline transcript auditor:

- **Deterministic gate (`gate`):** Inspects `Agent` tool calls on stdin, enforces explicit `model`, `effort` (capability-gated via `probe`), and lean `subagent_type` for read-only work, and returns a single-turn retry patch on deny.
- **Fail-open resilience:** Corrupt JSON, missing config, full disk, oversized stdin (`> 1 MiB`), or repeat-deny loops (`>= 2` identical denies in 10 minutes) fail open without blocking developer flow.
- **Offline verification (`verify` & `report`):** Audits completed Claude Code JSONL transcripts to detect requested-vs-actual model mismatches and summarizes real transcript token usage (`null` when absent, never invented `0`).
- **Cryptographically signed updates (`update`):** Optional HTTPS-only manifest updates verified against a pinned Ed25519 public key with anti-downgrade protection.

## Architecture & Guarantees

- **Zero runtime dependencies:** Node.js built-ins only; zero `node_modules` supply-chain surface.
- **Offline by default:** Only explicit `subagent-gate update` makes HTTPS requests.
- **Hardened CI & supply chain:** `permissions: read-all`, 40-char SHA-pinned Actions, CodeQL, OpenSSF Scorecard, Dependabot, and OIDC npm provenance publishing.

## Current Verified Status

- `66 / 66` tests passing on Windows 11 (Node 24) and WSL2 Linux (Node 20).
- Hot-path p95 latency: `97.5 ms` on Windows 11 (vs `81.1 ms` empty `node -e ""`), `86.1 ms` on WSL2 Linux.
- Paired token/cost savings: unmeasured (`null`) until `>= 30` paired benchmark runs are collected via `bench/stats.mjs`.
