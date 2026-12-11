# Paired Benchmark Protocol

Savings are **unmeasured** until at least 30 paired runs (`guard_off` vs `guard_on`) are recorded and analyzed.

## Method
1. Use the pre-registered tasks in `bench/tasks.json`.
2. Alternate arm order (`guard_off` then `guard_on`, next task `guard_on` then `guard_off`).
3. Retain all failures and retries; never drop outliers or fabricate missing telemetry.
4. Keep unknown token or cost fields as `null`, never `0`.
5. Compute medians and 10,000-resample bootstrap 95% confidence intervals:

```sh
node bench/stats.mjs --input results.json
```

## Self-check
```sh
node bench/stats.mjs --selftest
```
