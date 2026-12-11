# Security Policy

## Supported Versions

`subagent-gate` supports the latest minor release on Node.js 20, 22, and 24.

## Reporting a Vulnerability

Please report security issues privately rather than opening a public issue:

- GitHub Security Advisories (preferred): https://github.com/csa7mdm/subagent-gate/security/advisories/new
- Email: [cs.a7md.m+subagent-gate-security@gmail.com](mailto:cs.a7md.m+subagent-gate-security@gmail.com)
- Response SLA: Initial acknowledgment within 72 hours; triage and remediation plan within 7 days.
- Please include a minimal reproduction payload and sanitized `subagent-gate doctor --report` output (never send raw prompts, secrets, or local paths).

## Security Guarantees

- Zero external runtime dependencies (Node.js built-ins only).
- Offline-first: only `subagent-gate update` performs explicit HTTPS network calls.
- Fail-open on corrupt config, unreadable state, or oversized stdin (`> 1 MiB`).
- Ed25519 signature verification and anti-downgrade checks on update manifests.
- Symlink and path traversal refusal on log, state, and transcript reads/writes.
