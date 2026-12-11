import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyTranscripts } from '../../src/core/transcript.mjs';
import { makeTempDir } from '../lib/harness.mjs';
import path from 'node:path';

test('e2e: offline verify against isolated temp dir (real Claude Code live spawn UNVERIFIED)', () => {
  const tmp = makeTempDir();
  try {
    const res = verifyTranscripts({
      dir: path.join(tmp.dir, 'empty-projects'),
      logPath: path.join(tmp.dir, 'decisions.jsonl'),
    });
    assert.equal(res.checked, 0);
    assert.equal(res.mismatched, 0);
  } finally {
    tmp.cleanup();
  }
});
