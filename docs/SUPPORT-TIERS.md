# OS and Runtime Support Tiers

`subagent-gate` uses zero external dependencies and Node.js built-ins only (`>= 20.0.0`).

## Tier 1: Verified in CI
- Linux (Ubuntu / WSL2), Node 20+
- Windows 11 (x64), Node 20+

## Tier 2: Community-verified
- None yet. Help us verify by running `subagent-gate doctor --report` and opening a Verified On issue.

## Tier 3: Wanted (Help us verify)
- macOS (Apple Silicon / Intel), Node 20+
- Windows ARM64, Node 20+
- Linux ARM64, Node 20+

## How to help verify a platform
1. Run `node --test` and `subagent-gate doctor --report`.
2. Open a GitHub issue using the **Verified On** template and paste the sanitized report.
