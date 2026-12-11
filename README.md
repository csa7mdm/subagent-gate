# subagent-gate

If you use Claude Code with subagents, you have probably noticed the same thing I did: you ask a subagent to do a simple `grep` or list a few files, and because it did not specify a `model` or `effort`, it silently inherits your main session's most expensive model and highest thinking budget.

I built `subagent-gate` to put a lightweight, local bouncer right in front of that `Agent` call.

No dependencies. No daemon. No cloud telemetry. Just plain Node.js (`>= 20`) reading stdin, checking your rules, and getting out of your way.

## How it actually works

Every time Claude Code is about to spawn a subagent, its `PreToolUse` hook pipes the tool call JSON into `subagent-gate gate`:

1. It looks at the prompt and description to see if the task is read-only (searching, listing, summarizing) or write work (editing, fixing, building).
2. It checks that `model`, `effort` (when your Claude Code version supports it), and a lean `subagent_type` (for read-only tasks) are explicitly set.
3. If something is missing, it blocks the spawn before a single token is spent and tells Claude Code the exact `{model, effort, subagent_type}` to retry with.
4. If anything goes wrong (bad JSON, missing config, full disk, huge stdin), it **fails open** so it never breaks your flow. And if the same call gets denied twice within 10 minutes, a loop breaker lets it through.

## What I want to be upfront about

I would rather give you honest numbers than hype:

- **Token and cost savings are unmeasured right now.** I am not going to slap a "saves 60%!" badge on this repo until we have at least 30 paired benchmark runs (`guard_off` vs `guard_on`) analyzed with the bootstrap script in `bench/stats.mjs`.
- **Cold-start latency is not under 80 ms yet.** On Windows, an empty `node -e ""` process already takes ~81 ms, and `subagent-gate gate` sits around 97.5 ms p95 (86.1 ms p95 on WSL2). Optional modules (`probe`, `verify`, `report`) are lazy-loaded so the hot path stays as thin as Node allows.
- **Tested platforms:** 66/66 automated tests pass on Windows 11 (Node 24) and WSL2 Linux (Node 20). macOS and ARM CI runners are wired into GitHub Actions, and I would love your help verifying them (see `docs/SUPPORT-TIERS.md`).
- **Offline by default:** Nothing in this repo touches the network except `subagent-gate update` when you explicitly run it, and even then it only accepts HTTPS and Ed25519-signed manifests.

## Try it in 30 seconds

```bash
# 1. See the exact diff for your Claude Code settings.json (does not touch disk)
node bin/cli.mjs init

# 2. Apply it safely (creates a timestamped backup first)
node bin/cli.mjs init --apply --yes

# 3. Check your local setup
node bin/cli.mjs doctor
```

Want to test it without blocking anything first? Pass `--dry-run` to `gate` to log what *would* have been denied, or `--explain` to see why a call was classified the way it was.

## All commands

- `subagent-gate gate [--policy <path>] [--dry-run] [--explain]`: The PreToolUse hook itself.
- `subagent-gate probe [--cc-version <semver>] [--json]`: Records only the top-level key names of `tool_input` (never your prompts or values) so `effort` gating only turns on when your Claude Code version supports it.
- `subagent-gate verify [--dir <path>] [--log <path>] [--json]`: Audits completed subagent transcripts offline to catch silent mismatches between the model you asked for and the model that actually ran. Exits `1` on mismatch.
- `subagent-gate report [--log <path>] [--transcripts <dir>] [--json]`: Summarizes your local decision log, latency p50/p95, and real token usage from transcripts (`null` when absent, never fabricated `0`).
- `subagent-gate check <policy.json> [--json]`: Validates a routing policy file in CI.
- `subagent-gate import --from better-model|subagent-tuner|claude-code-router --input <path> --dry-run`: Preview-only migration from other routing configs without touching your source file.
- `subagent-gate update [--url <https-url>] [--auto] [--yes] [--json]`: Pulls and verifies Ed25519-signed tier updates over HTTPS.
- `subagent-gate doctor [--report]`: Runs health checks; `--report` prints a scrubbed markdown block with zero paths, usernames, or prompts.

## Run the tests yourself

```bash
npm test
npm run dup-check
npm run leak-guard
npm run check-workflows
node bench/stats.mjs --selftest
```

## More reading

- [Privacy and Offline Guarantees](docs/PRIVACY.md)
- [OS and Runtime Support Tiers](docs/SUPPORT-TIERS.md)
- [Security Policy](docs/SECURITY.md)
- [Paired Benchmark Protocol](bench/README.md)
- [Adapter Contract](src/adapters/README.md)
- [Contributing](CONTRIBUTING.md)

## License

MIT
