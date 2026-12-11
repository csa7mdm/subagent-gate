import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { buildReport, formatReportText } from '../../src/core/report.mjs';
import { bootstrapMedianCI, summarizePairedRuns } from '../../bench/stats.mjs';
import { REPO_ROOT, makeTempDir } from '../lib/harness.mjs';

const SAMPLE_LOG = path.join(REPO_ROOT, 'test', 'fixtures', 'logs', 'sample-decisions.jsonl');
const TRANSCRIPT_FIXTURES = path.join(REPO_ROOT, 'test', 'fixtures', 'transcripts');

test('buildReport matches golden summary on sample-decisions.jsonl and keeps absent usage null', () => {
  const rep = buildReport({ logPath: SAMPLE_LOG });
  assert.equal(rep.total, 4);
  assert.equal(rep.allowed, 2);
  assert.equal(rep.denied, 1);
  assert.equal(rep.wouldDeny, 1);
  assert.equal(rep.denyRate, 0.25);
  assert.equal(rep.retriesAfterDeny, 1);
  assert.equal(rep.corruptedLines, 1);
  assert.equal(rep.latencyMs.p50, 12.5);
  assert.equal(rep.latencyMs.p95, 20);
  assert.deepEqual(rep.byClass, { 'read-only': 2, work: 2 });
  assert.deepEqual(rep.byModel, { haiku: 1, sonnet: 1 });
  assert.deepEqual(rep.byEffort, { low: 1, medium: 1 });
  assert.equal(rep.usage.inputTokens, null);
  assert.equal(rep.usage.outputTokens, null);
  assert.equal(rep.usage.cacheReadTokens, null);
  assert.equal(rep.usage.costUsd, null);

  const text = formatReportText(rep);
  assert.match(text, /inputTokens=null/);
  assert.match(text, /costUsd=null/);
});

test('buildReport aggregates real transcript usage and keeps missing fields null', () => {
  const rep = buildReport({ logPath: SAMPLE_LOG, transcriptsDir: TRANSCRIPT_FIXTURES });
  assert.equal(rep.usage.inputTokens, 5200);
  assert.equal(rep.usage.outputTokens, 1200);
  assert.equal(rep.usage.cacheReadTokens, null);
  assert.equal(rep.usage.costUsd, null);
});

test('buildReport handles missing/empty decision log cleanly without fabricating zeros', () => {
  const tmp = makeTempDir();
  try {
    const rep = buildReport({ logPath: path.join(tmp.dir, 'missing.jsonl') });
    assert.equal(rep.total, 0);
    assert.equal(rep.denyRate, null);
    assert.equal(rep.latencyMs.p50, null);
    assert.equal(rep.latencyMs.p95, null);
    assert.equal(rep.usage.inputTokens, null);
    assert.equal(rep.usage.costUsd, null);
    assert.match(formatReportText(rep), /no decisions recorded yet/);
  } finally {
    tmp.cleanup();
  }
});

test('bench/stats.mjs deterministic seeded bootstrap 95% CI and min-sample guard', () => {
  const vals = [10, 12, 11, 15, 14, 13, 12, 16, 11, 14];
  const r1 = bootstrapMedianCI(vals, { resamples: 2000, seed: 42 });
  const r2 = bootstrapMedianCI(vals, { resamples: 2000, seed: 42 });
  assert.deepEqual(r1, r2, 'seeded bootstrap must be deterministic');
  assert.equal(r1.n, 10);
  assert.equal(r1.median, 12.5);
  assert.ok(r1.ci95[0] <= r1.median && r1.ci95[1] >= r1.median);
  assert.equal(r1.meetsMinSample, false);

  const paired = summarizePairedRuns([{ off: 100, on: 60 }, { off: 120, on: 70 }], { resamples: 500, seed: 7 });
  assert.equal(paired.status, 'unmeasured_under_30_pairs');
  assert.equal(paired.meetsMinSample, false);
  assert.equal(paired.deltaMedian, 45);
});
