import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir } from '../lib/harness.mjs';
import { discoverTranscriptFiles, parseTranscriptFile } from '../../src/core/transcript.mjs';

test('security: transcript discovery refuses symlinks and junctions', (t) => {
  const tmp = makeTempDir();
  try {
    const outsideDir = path.join(tmp.dir, 'outside');
    const scanDir = path.join(tmp.dir, 'scan');
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.mkdirSync(scanDir, { recursive: true });

    const secretFile = path.join(outsideDir, 'secret.jsonl');
    fs.writeFileSync(secretFile, '{"agentId":"secret","message":{"model":"claude-opus-4-6"}}\n', 'utf8');

    const linkDir = path.join(scanDir, 'linked-dir');
    try {
      fs.symlinkSync(outsideDir, linkDir, 'junction');
    } catch (err) {
      if (err && (err.code === 'EPERM' || err.code === 'EACCES')) {
        t.skip('symlink creation requires elevated privilege on this host');
        return;
      }
      throw err;
    }

    const res = discoverTranscriptFiles(scanDir);
    assert.equal(res.files.length, 0, 'linked directory transcripts must not be traversed');
    assert.ok(res.skippedSymlinks >= 1, 'skippedSymlinks should be incremented');

    const directLink = path.join(scanDir, 'linked.jsonl');
    try {
      fs.symlinkSync(secretFile, directLink, 'file');
      const parsed = parseTranscriptFile(directLink);
      assert.equal(parsed.ok, false);
      assert.equal(parsed.reason, 'symlink_refused');
    } catch (err) {
      if (!err || (err.code !== 'EPERM' && err.code !== 'EACCES')) throw err;
    }
  } finally {
    tmp.cleanup();
  }
});
