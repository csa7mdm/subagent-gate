import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { runCli, REPO_ROOT, makeTempDir } from '../lib/harness.mjs';
import { appendLogEntry } from '../../src/core/log.mjs';

test('report CLI spawns cleanly and leaks zero paths, prompts, or secrets', () => {
  const tmp = makeTempDir();
  try {
    const logPath = path.join(tmp.dir, 'decisions.jsonl');
    const secretCanary = 'SECRET_PROMPT_CANARY_887766';
    appendLogEntry(logPath, {
      event: 'deny',
      class: 'read-only',
      signature: 'sig-priv',
      model: null,
      effort: null,
      reason: `contains ${secretCanary}`,
      latencyMs: 14.2,
    });

    const resJson = runCli(['report', '--log', logPath, '--json']);
    assert.equal(resJson.status, 0, resJson.stderr);
    const parsed = JSON.parse(resJson.stdout);
    assert.equal(parsed.total, 1);
    assert.equal(parsed.denied, 1);
    assert.equal(parsed.usage.inputTokens, null);
    assert.equal(parsed.usage.costUsd, null);

    // Privacy check: no file paths, home dir, or reason/prompt secrets in JSON or text output
    assert.equal(resJson.stdout.includes(secretCanary), false, 'secret leaked in JSON report');
    assert.equal(resJson.stdout.includes(tmp.dir), false, 'temp path leaked in JSON report');

    const resText = runCli(['report', '--log', logPath]);
    assert.equal(resText.status, 0, resText.stderr);
    assert.equal(resText.stdout.includes(secretCanary), false, 'secret leaked in text report');
    assert.equal(resText.stdout.includes(tmp.dir), false, 'temp path leaked in text report');
    assert.match(resText.stdout, /costUsd=null/);

    // Also test against golden fixture
    const sampleLog = path.join(REPO_ROOT, 'test', 'fixtures', 'logs', 'sample-decisions.jsonl');
    const resGolden = runCli(['report', '--log', sampleLog, '--json']);
    assert.equal(resGolden.status, 0, resGolden.stderr);
    const golden = JSON.parse(resGolden.stdout);
    assert.equal(golden.total, 4);
    assert.equal(golden.denyRate, 0.25);
  } finally {
    tmp.cleanup();
  }
});
