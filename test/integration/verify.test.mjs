import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, runCli, buildFakeTranscript } from '../lib/harness.mjs';
import { appendLogEntry } from '../../src/core/log.mjs';

test('verify CLI returns exit 0 on match and unknown, exit 1 on mismatch', () => {
  const tmp = makeTempDir();
  try {
    const subDir = path.join(tmp.dir, 'proj', 'sess1', 'subagents');
    fs.mkdirSync(subDir, { recursive: true });
    const logPath = path.join(tmp.dir, 'decisions.jsonl');

    // Case 1: Match -> exit 0
    appendLogEntry(logPath, { event: 'allow', model: 'haiku', effort: 'low', signature: 'sig-ok' });
    fs.writeFileSync(
      path.join(subDir, 'a1.jsonl'),
      buildFakeTranscript([
        { agentId: 'a1', signature: 'sig-ok', message: { model: 'claude-haiku-4-5-20251001' }, effort: 'low' },
      ]),
      'utf8',
    );
    const resMatch = runCli(['verify', '--dir', tmp.dir, '--log', logPath, '--json']);
    assert.equal(resMatch.status, 0, resMatch.stderr);
    const outMatch = JSON.parse(resMatch.stdout);
    assert.equal(outMatch.checked, 1);
    assert.equal(outMatch.matched, 1);
    assert.equal(outMatch.mismatched, 0);
    assert.equal(outMatch.unknown, 0);

    // Case 2: Add truncated/missing-field transcript (still 0 mismatches -> exit 0)
    appendLogEntry(logPath, { event: 'allow', model: 'haiku', effort: 'low', signature: 'sig-unk' });
    fs.writeFileSync(
      path.join(subDir, 'a2.jsonl'),
      '{"agentId":"a2","signature":"sig-unk","message":{"model":"claude-haiku-4-5-20251001"}}\r\n{truncated\r\n',
      'utf8',
    );
    const resUnk = runCli(['verify', '--dir', tmp.dir, '--log', logPath, '--json']);
    assert.equal(resUnk.status, 0, resUnk.stderr);
    const outUnk = JSON.parse(resUnk.stdout);
    assert.equal(outUnk.checked, 2);
    assert.equal(outUnk.matched, 1);
    assert.equal(outUnk.unknown, 1);
    assert.equal(outUnk.mismatched, 0);

    // Case 3: Add mismatch (requested haiku/low, served opus/high) -> exit 1
    appendLogEntry(logPath, { event: 'allow', model: 'haiku', effort: 'low', signature: 'sig-bad' });
    fs.writeFileSync(
      path.join(subDir, 'a3.jsonl'),
      buildFakeTranscript([
        { agentId: 'a3', signature: 'sig-bad', message: { model: 'claude-opus-4-6' }, effort: 'high' },
      ]),
      'utf8',
    );
    const resBad = runCli(['verify', '--dir', tmp.dir, '--log', logPath, '--json']);
    assert.equal(resBad.status, 1, 'verify must exit 1 when mismatch is detected');
    const outBad = JSON.parse(resBad.stdout);
    assert.equal(outBad.checked, 3);
    assert.equal(outBad.matched, 1);
    assert.equal(outBad.unknown, 1);
    assert.equal(outBad.mismatched, 1);
  } finally {
    tmp.cleanup();
  }
});

test('verify CLI handles empty transcript dir cleanly with exit 0', () => {
  const tmp = makeTempDir();
  try {
    const res = runCli(['verify', '--dir', path.join(tmp.dir, 'nonexistent'), '--log', path.join(tmp.dir, 'none.jsonl'), '--json']);
    assert.equal(res.status, 0, res.stderr);
    const out = JSON.parse(res.stdout);
    assert.equal(out.checked, 0);
    assert.equal(out.mismatched, 0);
  } finally {
    tmp.cleanup();
  }
});
