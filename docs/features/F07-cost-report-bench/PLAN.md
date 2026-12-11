# F07: Measured Cost Report and Benchmark Harness

## Goal
Summarize real hook decisions and transcript usage honestly (null when absent, never 0) and ship a pre-registered paired benchmark harness with bootstrap 95% CI.

## Behaviour
- `src/cmd/report.mjs` reads the decision log (+ transcripts when present) and reports:
  - Total calls, deny rate, dry-run would-deny count, model/effort mix, spawns per class, retries after deny, p50/p95 hook latency (ms).
  - Token and cost numbers are shown ONLY when transcripts contain real usage fields; otherwise explicitly `null` (never rendered as `0`).
  - Zero private paths, prompts, or secrets in output.
- `bench/` harness:
  - `bench/tasks.json`: pre-registered task list for paired runs (guard on vs guard off).
  - `bench/stats.mjs`: pure Node built-in script computing medians and 10,000-resample bootstrap 95% confidence intervals.
  - `README.md` explicitly states savings are "unmeasured" until >= 30 paired runs exist.

## Files touched
- Primary owner: `src/cmd/report.mjs`, `bench/tasks.json`, `bench/stats.mjs`, `bench/README.md`, `test/fixtures/logs/sample-decisions.jsonl`, `test/unit/report.test.mjs`, `test/integration/report.test.mjs`.

## Shared modules reused
- Shared Library Check: checked shared catalog; zero external/private code copied.
- Reuses `src/core/log.mjs`, `src/core/transcript.mjs`, `src/core/platform.mjs`, `test/lib/harness.mjs`.

## Inputs and outputs
- CLI: `subagent-gate report [--log <path>] [--transcripts <dir>] [--json]`.
- JSON output: `{"total":N,"denied":N,"denyRate":0.25,"retriesAfterDeny":N,"latencyMs":{"p50":12,"p95":28},"byClass":{...},"byModel":{...},"usage":{"inputTokens":null,"outputTokens":null,"costUsd":null}}`.

## Edge cases
- Empty or missing decision log -> clean zero-crash message; single-entry latency p50/p95; transcripts without usage fields -> `null`, never `0`; corrupted JSONL line -> skipped with count.

## Tests per layer L1..L6
- L1: `test/unit/report.test.mjs` golden output on `sample-decisions.jsonl`, empty log, null-vs-zero assertion, `bench/stats.mjs` deterministic seeded bootstrap check.
- L2: `test/integration/report.test.mjs` CLI spawn check.
- L5: privacy check asserting no home path, prompt text, or secrets appear in `report` output.

## Acceptance commands
- Precondition: requires F00, F01, and F02 merged.
- `node --test test/unit/report.test.mjs test/integration/report.test.mjs` -> exit 0, golden report matches and `null` is never rendered as `0`.

## Out of scope
- Fabricating or estimating token/cost savings from heuristics; running paid benchmark batches automatically.

## Depends on
- F00, F01, F02.

## Evidence to attach
- Unit + integration test output; golden JSON report snapshot; `bench/stats.mjs` selftest output.
