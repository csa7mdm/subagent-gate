# Security Policy

## Supported Versions
`subagent-gate` supports the latest minor release on Node.js 20, 22, and 24.

## Reporting a Vulnerability
Please report security issues privately rather than opening a public issue:
- Email: `cs.a7md.m+subagent-gate-security@gmail.com`
- Include a minimal reproduction payload and sanitized `subagent-gate doctor --report` output.

## Security Guarantees
- Zero external runtime dependencies (Node.js built-ins only).
- Offline-first: only `subagent-gate update` performs HTTPS network calls.
- Fail-open on corrupt config, unreadable state, or oversized stdin (> 1 MiB).
- Ed25519 signature verification and anti-downgrade checks on update manifests.
- Symlink and path traversal refusal on log and transcript reads.
