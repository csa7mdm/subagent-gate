# Contributing to subagent-gate

## Local Setup
Requires Node.js >= 20.0.0 with zero `npm install` steps.

```sh
npm test
npm run dup-check
npm run leak-guard
npm run check-workflows
```

## Coding Rules
- Zero external dependencies; Node.js built-ins only (ESM).
- Keep shared logic in `src/core/`; keep `process.platform` and `os.homedir` only in `src/core/platform.mjs`.
- Keep unknown telemetry as `null`, never `0`.
- Do not add startup overhead to `gate` (use lazy dynamic imports for optional modules).
- Never commit private paths, usernames, or secrets.
