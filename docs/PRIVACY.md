# Privacy and Offline Guarantees

## Offline-first
- `gate`, `probe`, `verify`, `report`, `init`, and `doctor` perform zero network calls.
- Only the explicit `update` command makes a network request when invoked by the user.

## Keys-only capability probe
- `subagent-gate probe` inspects only top-level key names of `tool_input`.
- Prompt text, descriptions, nested values, file paths, and secrets are never written to `capabilities.json`.

## Sanitized reports
- `subagent-gate doctor --report` outputs only OS, CPU architecture, Node version, Claude Code version, observed key names, and sanitized check statuses.
- Home directories, usernames, local paths, prompts, and environment variables are scrubbed before output.
- Issue URLs are printed for manual opt-in and are never submitted automatically.
