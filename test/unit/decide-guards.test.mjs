import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { makeTempDir, createFakeClock, runCli, REPO_ROOT } from '../lib/harness.mjs';
import { readJsonFile } from '../../src/core/validate.mjs';
import { decide, DEFAULT_POLICY } from '../../src/core/decide.mjs';
import { mergePolicy } from '../../src/core/routing.mjs';
import { readLogEntries } from '../../src/core/log.mjs';
import { run as runGate } from '../../src/cmd/gate.mjs';

const CORPUS = readJsonFile(path.join(REPO_ROOT, 'test', 'fixtures', 'payloads', 'safe-suggestions-corpus.json'));

for (const tc of CORPUS) {
  test(`safe-suggestions corpus: ${tc.name}`, () => {
    const policy = tc.policyOverride ? mergePolicy(DEFAULT_POLICY, tc.policyOverride) : DEFAULT_POLICY;
    const res = decide(tc.payload, policy, { effortSupported: true });
    assert.equal(res.allow, tc.expectAllow);
    assert.equal(res.explain.class, tc.expectClass);
  });
}

test('loop breaker: denied once, allowed on repeat within 10m, denied again after 10m', async () => {
  const tmp = makeTempDir();
  const clock = createFakeClock();
  const logPath = path.join(tmp.dir, 'decisions.jsonl');
  const stdin = JSON.stringify({
    tool_name: 'Agent',
    tool_input: { model: 'haiku', effort: 'low', subagent_type: 'general-purpose', prompt: 'search repo' },
  });

  try {
    // Capture stdout via gate run
    const calls = [];
    const origWrite = process.stdout.write.bind(process.stdout);
    process.stdout.write = (chunk) => { calls.push(String(chunk)); return true; };

    try {
      await runGate({ flags: { log: logPath } }, { stdin, now: clock.now, routing: DEFAULT_POLICY });
      assert.equal(calls.length, 1, '1st call must deny');
      assert.match(calls[0], /spawn NOT started/);

      clock.advance(2 * 60 * 1000);
      await runGate({ flags: { log: logPath } }, { stdin, now: clock.now, routing: DEFAULT_POLICY });
      assert.equal(calls.length, 1, '2nd call within 10m must allow via loop breaker (no stdout)');

      clock.advance(11 * 60 * 1000);
      await runGate({ flags: { log: logPath } }, { stdin, now: clock.now, routing: DEFAULT_POLICY });
      assert.equal(calls.length, 2, '3rd call after 10m window must deny again');
    } finally {
      process.stdout.write = origWrite;
    }

    const events = [...readLogEntries(logPath)].map((x) => x.entry.event);
    assert.deepEqual(events, ['deny', 'allow_loop_break', 'deny']);
  } finally {
    tmp.cleanup();
  }
});

test('--dry-run logs would_deny and never denies; --explain prints structured rationale', () => {
  const tmp = makeTempDir();
  try {
    const logPath = path.join(tmp.dir, 'decisions.jsonl');
    const env = { SUBAGENT_GATE_STATE_DIR: tmp.dir, SUBAGENT_GATE_CONFIG_DIR: tmp.dir };
    const payload = JSON.stringify({
      tool_name: 'Agent',
      tool_input: { subagent_type: 'general-purpose', prompt: 'search repo' },
    });

    const dry = runCli(['gate', '--dry-run', '--log', logPath], { stdin: payload, env });
    assert.equal(dry.status, 0);
    assert.equal(dry.stdout, '');
    const entries = [...readLogEntries(logPath)];
    assert.equal(entries.length, 1);
    assert.equal(entries[0].entry.event, 'would_deny');

    const exp = runCli(['gate', '--explain', '--log', logPath], { stdin: payload, env });
    assert.equal(exp.status, 0);
    const parsed = JSON.parse(exp.stdout);
    assert.equal(parsed.decision, 'deny');
    assert.equal(parsed.class, 'read-only');
    assert.ok(parsed.matchedRead.includes('search'));
  } finally {
    tmp.cleanup();
  }
});

test('mutation check: flipping each core rule fails at least one invariant', () => {
  const suite = (policy, caps, opts) => {
    const r1 = decide({ tool_name: 'Agent', tool_input: { model: 'sonnet', effort: 'medium', subagent_type: 'general-purpose', prompt: 'find the bug and fix it' } }, policy, caps, opts);
    const r2 = decide({ tool_name: 'Agent', tool_input: { model: 'haiku', effort: 'low', subagent_type: 'general-purpose', prompt: 'search repo' } }, policy, caps, opts);
    const r3 = decide({ tool_name: 'Agent', tool_input: { model: 'haiku', subagent_type: 'mapper', prompt: 'search repo' } }, policy, caps, opts);
    return r1.allow === true && r2.allow === false && r3.allow === false;
  };

  assert.equal(suite(DEFAULT_POLICY, { effortSupported: true }, {}), true, 'baseline must pass');
  // Mutant 1: remove writeKeywords -> breaks write-intent override (r1 fails)
  assert.equal(suite({ ...DEFAULT_POLICY, writeKeywords: [] }, { effortSupported: true }, {}), false);
  // Mutant 2: remove readOnlyKeywords -> breaks read-only general-purpose deny (r2 fails)
  assert.equal(suite({ ...DEFAULT_POLICY, readOnlyKeywords: [] }, { effortSupported: true }, {}), false);
  // Mutant 3: disable effortSupported -> breaks missing effort deny (r3 fails)
  assert.equal(suite(DEFAULT_POLICY, { effortSupported: false }, {}), false);
  // Mutant 4: force loopBroken -> breaks deny (r2/r3 fail)
  assert.equal(suite(DEFAULT_POLICY, { effortSupported: true }, { recentDenials: 2 }), false);
});
