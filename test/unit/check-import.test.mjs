import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, runCli, REPO_ROOT } from '../lib/harness.mjs';
import { importFromTool } from '../../src/core/importer.mjs';

test('check CLI validates valid policy (exit 0) and rejects invalid/missing policy (exit 1)', () => {
  const validPreset = path.join(REPO_ROOT, 'presets', 'balanced.json');
  const ok = runCli(['check', validPreset, '--json']);
  assert.equal(ok.status, 0, ok.stderr);
  const okOut = JSON.parse(ok.stdout);
  assert.equal(okOut.valid, true);
  assert.deepEqual(okOut.problems, []);

  const tmp = makeTempDir();
  try {
    const badPath = path.join(tmp.dir, 'bad.json');
    fs.writeFileSync(badPath, JSON.stringify({ version: 'wrong', tiers: {} }), 'utf8');
    const bad = runCli(['check', badPath, '--json']);
    assert.equal(bad.status, 1);
    const badOut = JSON.parse(bad.stdout);
    assert.equal(badOut.valid, false);
    assert.ok(badOut.problems.length > 0);

    const missing = runCli(['check', path.join(tmp.dir, 'nope.json'), '--json']);
    assert.equal(missing.status, 1);
  } finally {
    tmp.cleanup();
  }
});

test('importFromTool and import CLI map all 3 supported tools read-only and reject unknown formats', () => {
  const bm = importFromTool('better-model', {
    tiers: { fast: 'haiku-fast', standard: 'sonnet-4', heavy: 'opus-4' },
    allowList: ['custom-agent'],
  });
  assert.equal(bm.ok, true);
  assert.equal(bm.policy.tiers.cheap, 'haiku-fast');
  assert.equal(bm.policy.tiers.mid, 'sonnet-4');
  assert.equal(bm.policy.tiers.top, 'opus-4');
  assert.ok(bm.policy.allowList.includes('custom-agent'));

  const st = importFromTool('subagent-tuner', {
    routing: {
      readOnly: { model: 'haiku', effort: 'low', agentType: 'Explore' },
      work: { model: 'sonnet', effort: 'medium', agentType: 'general-purpose' },
    },
  });
  assert.equal(st.ok, true);
  assert.equal(st.policy.classes['read-only'].agentType, 'Explore');

  const ccr = importFromTool('claude-code-router', {
    Router: { background: 'haiku', default: 'sonnet', think: 'opus' },
  });
  assert.equal(ccr.ok, true);
  assert.equal(ccr.policy.tiers.top, 'opus');

  const unk = importFromTool('mystery-tool', { foo: 'bar' });
  assert.equal(unk.ok, false);
  assert.equal(unk.error, 'unsupported_import_format');

  const tmp = makeTempDir();
  try {
    const srcPath = path.join(tmp.dir, 'ccr.json');
    const raw = JSON.stringify({ Router: { background: 'haiku', default: 'sonnet', think: 'opus' } });
    fs.writeFileSync(srcPath, raw, 'utf8');

    const res = runCli(['import', '--from', 'claude-code-router', '--input', srcPath, '--dry-run', '--json']);
    assert.equal(res.status, 0, res.stderr);
    const out = JSON.parse(res.stdout);
    assert.equal(out.ok, true);
    assert.equal(out.dryRun, true);
    assert.equal(fs.readFileSync(srcPath, 'utf8'), raw, 'import must not modify source file');

    const resUnk = runCli(['import', '--from', 'unknown-tool', '--input', srcPath, '--dry-run']);
    assert.equal(resUnk.status, 1);
  } finally {
    tmp.cleanup();
  }
});
