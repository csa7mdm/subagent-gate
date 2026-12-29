<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/banner-light.svg">
  <img alt="subagent-gate hero banner" src="assets/banner-dark.svg" width="100%">
</picture>

<br/>

<img src="assets/logo.svg" alt="subagent-gate logo" width="64" height="64" />

# subagent-gate

**Zero-dependency PreToolUse policy gate for Claude Code subagent spawns.**

*Stop letting a 2-second `grep` subagent silently inherit your most expensive model and highest thinking budget.*

[![CI](https://github.com/csa7mdm/subagent-gate/actions/workflows/ci.yml/badge.svg)](https://github.com/csa7mdm/subagent-gate/actions/workflows/ci.yml)
[![CodeQL](https://github.com/csa7mdm/subagent-gate/actions/workflows/codeql.yml/badge.svg)](https://github.com/csa7mdm/subagent-gate/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/csa7mdm/subagent-gate/badge)](https://scorecard.dev/viewer/?uri=github.com/csa7mdm/subagent-gate)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/18982/badge)](https://www.bestpractices.dev/projects/18982)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node >= 20](https://img.shields.io/badge/node-%3E%3D20-339933.svg)](package.json)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)
[![GitHub stars](https://img.shields.io/github/stars/csa7mdm/subagent-gate?style=flat-square&color=eab308&logo=github)](https://github.com/csa7mdm/subagent-gate/stargazers)

[30-Second Quickstart](#30-second-quickstart) · [How It Works](#how-it-works) · [Honest Benchmarks](#honest-numbers-and-trade-offs) · [CLI Reference](#cli-reference) · [Security](SECURITY.md) · [One-Pager](docs/ONE-PAGER.md)

</div>

---

If you use Claude Code with subagents, you have probably hit the same quiet tax I did: you ask a subagent to search a folder or list a few files, and because the spawn did not specify `model` or `effort`, it silently inherits your main session's most expensive model and highest thinking budget.

I built `subagent-gate` to put a lightweight, local bouncer right in front of that `Agent` call.

**0 runtime dependencies. 0 background daemons. 0 cloud telemetry.** Just plain Node.js (`>= 20`) reading stdin, checking your local rules, and getting out of your way.

---

## How it works

Every time Claude Code is about to spawn a subagent, its `PreToolUse` hook pipes the tool-call JSON into `subagent-gate gate`:

```mermaid
flowchart LR
  CC["Claude Code Agent()"] -->|"stdin JSON (PreToolUse)"| GATE["subagent-gate gate"]
  GATE -->|"model + effort + type OK"| ALLOW["Allow Spawn (exit 0)"]
  GATE -->|"missing or over-provisioned"| DENY["Hard Deny + Exact Retry Patch"]
  GATE -->|"corrupt JSON / error / 2x loop"| FAILOPEN["Fail-Open (never blocks flow)"]
  DENY -->|"Claude retries with patch"| CC
  ALLOW -->|"post-session audit"| VERIFY["subagent-gate verify / report"]
```

### What gets blocked (and how it repairs itself in 1 turn)

When a read-only search tries to spawn without `model` or `effort`:

```json
{
  "tool_name": "Agent",
  "tool_input": {
    "description": "Search auth middleware",
    "prompt": "Find every file that calls verifyJwt and list the line numbers."
  }
}
```

`subagent-gate` denies it before a single token is spent and returns a deterministic, copy-ready retry suggestion:

```text
DENIED: Read-only subagent spawn missing explicit model, effort, and lean subagent_type.
Retry with: {"model":"haiku","effort":"low","subagent_type":"Explore"}
```

- **Fail-open by design:** Corrupt JSON, unreadable config, full disk, or oversized stdin (`> 1 MiB`) will never freeze your session.
- **Built-in loop breaker:** If the exact same call is denied twice inside 10 minutes, the gate steps aside automatically.
- **Offline transcript auditor:** `subagent-gate verify` checks completed JSONL transcripts after the fact to catch silent mismatches between the requested model and the model that actually ran.

---

## Honest numbers and trade-offs

I would rather give you verifiable measurements than hype:

| Metric | Measured Value | Status / Methodology |
| :--- | :--- | :--- |
| Runtime dependencies | `0` (Node.js built-ins only) | Verified in [package.json](package.json) |
| Automated test suite | `66 / 66` pass (unit, integration, e2e, adversarial, security) | Verified on Windows 11 (Node 24) and WSL2 Linux (Node 20) |
| Hot-path cold start (Windows 11) | `97.5 ms` p95 (vs `81.1 ms` empty `node -e ""`) | Target `< 80 ms` **unmet** on Windows; optional modules are lazy-loaded |
| Hot-path cold start (WSL2 Linux) | `86.1 ms` p95 | Target `< 80 ms` **unmet**; tracked transparently |
| Adversarial L4 bypass rate | `0` bypasses across evasion suite (incl. zero-width chars) | Verified in [test/adversarial/evasion.test.mjs](test/adversarial/evasion.test.mjs) |
| Token & cost savings | **Unmeasured (`null`)** | Requires `>= 30` paired runs (`guard_off` vs `guard_on`) via [bench/stats.mjs](bench/stats.mjs) |
| macOS & ARM CI runners | Wired in [.github/workflows/ci.yml](.github/workflows/ci.yml) | Community verification welcome via [SUPPORT-TIERS.md](docs/SUPPORT-TIERS.md) |

> **Zero fabricated telemetry:** `subagent-gate report` reads `input_tokens`, `output_tokens`, and `cache_read_input_tokens` strictly from real Claude Code JSONL transcripts. When a field is absent, it stays `null` (never invented `0`).

---

## 30-second quickstart

```bash
# 1. Clone (Node.js >= 20, zero npm install needed)
git clone https://github.com/csa7mdm/subagent-gate.git
cd subagent-gate

# 2. Preview the exact diff for your Claude Code settings.json (does not touch disk)
node bin/cli.mjs init

# 3. Apply safely (creates a timestamped backup first)
node bin/cli.mjs init --apply --yes

# 4. Verify your local setup
node bin/cli.mjs doctor
```

Want to observe before enforcing? Pass `--dry-run` to `gate` to log what *would* have been denied, or `--explain` to inspect why a prompt was classified as read-only vs write work.

> **Using subagent-gate in Claude Code?** If it caught an expensive default spawn, a [GitHub star](https://github.com/csa7mdm/subagent-gate/stargazers) helps other Claude Code users discover it (and [open an issue](https://github.com/csa7mdm/subagent-gate/issues/new) if a hook edge case slips through).

---

## CLI reference

| Command | Purpose |
| :--- | :--- |
| `subagent-gate gate [--policy <path>] [--dry-run] [--explain]` | `PreToolUse` hook enforcing explicit `model`, `effort`, and lean `subagent_type` |
| `subagent-gate init [--apply --yes]` | Dry-run diff and atomic, backed-up installation into Claude Code `settings.json` |
| `subagent-gate doctor [--report]` | Local health check; `--report` outputs a scrubbed markdown summary with zero paths or usernames |
| `subagent-gate probe [--cc-version <semver>] [--json]` | Captures only top-level `tool_input` key names (never prompts/values) to enable `effort` gating only when supported |
| `subagent-gate verify [--dir <path>] [--log <path>] [--json]` | Offline transcript auditor; exits `1` on requested-vs-actual model mismatch |
| `subagent-gate report [--log <path>] [--transcripts <dir>] [--json]` | Decision stats, p50/p95 latency, and real transcript token usage (`null` when absent) |
| `subagent-gate check <policy.json> [--json]` | CI validator for custom routing policies against [schemas/routing.schema.json](schemas/routing.schema.json) |
| `subagent-gate import --from <tool> --input <path> --dry-run` | Preview-only migration from `better-model`, `subagent-tuner`, or `claude-code-router` |
| `subagent-gate update [--url <https-url>] [--auto] [--yes] [--json]` | Explicit HTTPS-only tier update verified with pinned Ed25519 signature and anti-downgrade check |

---

## Verify everything locally

```bash
npm test
npm run dup-check
npm run leak-guard
npm run check-workflows
node bench/stats.mjs --selftest
```

---

## Documentation & governance

- [One-Pager & Architecture Overview](docs/ONE-PAGER.md)
- [Documentation Index (Wiki)](docs/wiki/INDEX.md)
- [Build Log & Decisions](docs/build-log.md)
- [Privacy & Offline Guarantees](docs/PRIVACY.md)
- [Security Policy & Ed25519 Verification](SECURITY.md)
- [OS & Runtime Support Tiers](docs/SUPPORT-TIERS.md)
- [Paired Benchmark Protocol](bench/README.md)
- [Adapter Contract](src/adapters/README.md)
- [Contributing](CONTRIBUTING.md) · [Code of Conduct](CODE_OF_CONDUCT.md)

---

## Ecosystem

Part of a local-first, zero-bloat AI engineering toolkit:

| Repository | Focus |
| :--- | :--- |
| [subagent-gate](https://github.com/csa7mdm/subagent-gate) | Zero-dependency PreToolUse policy gate for Claude Code subagent spawns |
| [hol-guard](https://github.com/csa7mdm/hol-guard) | Open-source runtime firewall for AI agents, tools, secrets, and MCP servers |
| [mizan](https://github.com/csa7mdm/mizan) | Local-first multi-agent control plane and SQLite FTS5 MCP hub |
| [a2a-gateway](https://github.com/csa7mdm/a2a-gateway) | Lean Rust A2A edge gateway with strict JSON/CSRF defense and SSE proxy |
| [rust-dev-mcp](https://github.com/csa7mdm/rust-dev-mcp) | Zero-unsafe Pure-Rust MCP server for borrow-checker diagnostics and hygiene gates |
| [langextract-core](https://github.com/csa7mdm/langextract-core) | Zero-unsafe Rust grounding, chunking, and multilingual alignment engine |

---

## License

[MIT](LICENSE)

<!-- maqam-suite:start -->
---

## Part of the Maqam Local-First Suite

> If **`subagent-gate`** saved you time, tokens, or debugging hours, a **Star** helps other engineers discover it.

| Tool | What It Solves | Quickstart |
| :--- | :--- | :--- |
| [mizan](https://github.com/csa7mdm/mizan) | 94% fewer prefix tokens across 5 AI coding agents (Node 24 + SQLite FTS5 MCP) | `npx mizan-os` |
| [a2a-gateway](https://github.com/csa7mdm/a2a-gateway) | 973.6 RPS in 13.5 MB RAM Rust A2A v1.0 + MCP 2.0 edge gateway | `cargo install a2a-gateway` |
| [DotNetDevMCP](https://github.com/csa7mdm/DotNetDevMCP) | 32 Roslyn compiler-backed .NET 10 tools for AI coding agents | `dotnet tool install -g DotNetDevMCP` |
| [langextract-core](https://github.com/csa7mdm/langextract-core) | 153x faster zero-unsafe Rust source grounding (Arabic + CJK) | `pip install langextract-core` |
| [maqam-proof](https://github.com/csa7mdm/maqam-proof) | Offline zero-knowledge Proof-of-Creation (Rust + WASM + RFC 3161) | [maqam.dev](https://maqam.dev) |
| [maqam-pulse](https://github.com/csa7mdm/maqam-pulse) | 801 KB pure-Rust zero-crate Win11 calm monitor & WASAPI spectrum | [Releases](https://github.com/csa7mdm/maqam-pulse/releases) |
| [rust-dev-mcp](https://github.com/csa7mdm/rust-dev-mcp) | 331.5 KB pure-Rust zero-dep MCP server for Rust codebases | `cargo install rust-dev-mcp` |

Built in Cairo by [Ahmed Mustafa](https://github.com/csa7mdm) · [maqam.dev](https://maqam.dev)
<!-- maqam-suite:end -->
