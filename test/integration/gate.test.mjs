import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { makeTempDir, runCli, REPO_ROOT, percentile } from '../lib/harness.mjs';
import { readJsonFile } from '../../src/core/validate.mjs';
import { MAX_STDIN_BYTES } from '../../src/adapters/claude-code.mjs';

const CORPUS = readJsonFile(path.join(REPO_ROOT, 'test', 'fixtures', 'payloads', 'gate-corpus.json'));

test('gate CLI integration across corpus + fail-open cases', () => {
  const tmp = makeTempDir();
  try {
    const env = { SUBAGENT_GATE_STATE_DIR: tmp.dir, SUBAGENT_GATE_CONFIG_DIR: tmp.dir };
    const latencies = [];

    for (const tc of CORPUS) {
      if (tc.caps && tc.caps.effortSupported === false) continue; // tested in F03 caps matrix
      const res = runCli(['gate'], { stdin: JSON.stringify(tc.payload), env });
      assert.equal(res.status, 0, `case ${tc.name} exited ${res.status}: ${res.stderr}`);
      latencies.push(res.elapsedMs);
      if (tc.expectAllow) {
        assert.equal(res.stdout, '', `expected empty stdout for ${tc.name}`);
      } else {
        const out = JSON.parse(res.stdout);
        assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse');
        assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
        assert.match(out.hookSpecificOutput.permissionDecisionReason, /spawn NOT started/);
      }
    }

    // Fail-open cases: empty stdin, malformed JSON, oversized stdin
    for (const [label, raw] of [
      ['empty', ''],
      ['bad-json', '{broken'],
      ['oversized', JSON.stringify({ tool_name: 'Agent', tool_input: { prompt: 'x'.repeat(MAX_STDIN_BYTES + 1024) } })],
    ]) {
      const res = runCli(['gate'], { stdin: raw, env });
      assert.equal(res.status, 0, `${label} must exit 0`);
      assert.equal(res.stdout, '', `${label} must output empty stdout (fail-open)`);
    }

    const p50 = Math.round(percentile(latencies, 50) * 10) / 10;
    const p95 = Math.round(percentile(latencies, 95) * 10) / 10;
    assert.ok(Number.isFinite(p50) && Number.isFinite(p95), `invalid latency p50=${p50} p95=${p95}`);
  } finally {
    tmp.cleanup();
  }
});
