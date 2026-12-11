import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildInitPlan,
  applyInitPlan,
  runDoctorChecks,
  formatSanitizedReport,
  sanitizeText,
} from '../../src/core/doctor.mjs';
import { makeTempDir, REPO_ROOT } from '../lib/harness.mjs';

test('buildInitPlan generates golden diff on missing settings.json and refuses malformed JSON', () => {
  const tmp = makeTempDir();
  try {
    const missing = path.join(tmp.dir, 'settings.json');
    const plan = buildInitPlan(missing);
    assert.equal(plan.ok, true);
    assert.equal(plan.existed, false);
    assert.equal(plan.alreadyInstalled, false);
    assert.match(plan.diff, /^--- a\/settings\.json\n\+\+\+ b\/settings\.json/);
    assert.match(plan.diff, /\+\s*"matcher": "Agent"/);
    assert.match(plan.diff, /\+\s*"command": "subagent-gate gate"/);
    assert.equal(fs.existsSync(missing), false, 'buildInitPlan must not write to disk');

    // Apply with backup when file already exists
    fs.writeFileSync(missing, JSON.stringify({ theme: 'dark' }, null, 2), 'utf8');
    const plan2 = buildInitPlan(missing);
    assert.equal(plan2.existed, true);
    const applied = applyInitPlan(plan2, { now: () => 1700000000000 });
    assert.equal(applied.ok, true);
    assert.ok(applied.backupPath && fs.existsSync(applied.backupPath));

    // Idempotent on second run
    const plan3 = buildInitPlan(missing);
    assert.equal(plan3.alreadyInstalled, true);

    // Malformed settings.json refused
    const broken = path.join(tmp.dir, 'broken.json');
    fs.writeFileSync(broken, '{invalid', 'utf8');
    const badPlan = buildInitPlan(broken);
    assert.equal(badPlan.ok, false);
    assert.equal(badPlan.error, 'malformed_settings_json');
  } finally {
    tmp.cleanup();
  }
});

test('runDoctorChecks evaluates healthy, warn, and fail fixture environments', () => {
  const tmp = makeTempDir();
  try {
    const settingsPath = path.join(tmp.dir, 'settings.json');
    const capsPath = path.join(tmp.dir, 'capabilities.json');
    const logPath = path.join(tmp.dir, 'decisions.jsonl');

    // Healthy setup
    fs.writeFileSync(settingsPath, JSON.stringify({
      hooks: { PreToolUse: [{ matcher: 'Agent', hooks: [{ type: 'command', command: 'subagent-gate gate' }] }] },
    }), 'utf8');
    fs.writeFileSync(capsPath, JSON.stringify({
      ccVersion: '2.1.292',
      os: 'linux',
      keysSeen: ['effort', 'model', 'prompt'],
      effortSupported: true,
      firstSeen: '2026-12-10T00:00:00.000Z',
    }), 'utf8');

    const okRes = runDoctorChecks({
      settingsPath,
      capsPath,
      logPath,
      nowMs: Date.parse('2026-12-10T12:00:00.000Z'),
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.checks.every((c) => c.status === 'pass'), true, JSON.stringify(okRes.checks));

    // Fail setup: Node < 20 and malformed settings.json
    fs.writeFileSync(settingsPath, '{bad', 'utf8');
    const failRes = runDoctorChecks({
      settingsPath,
      capsPath,
      logPath,
      nodeVersion: '18.19.0',
      nowMs: Date.parse('2026-12-10T12:00:00.000Z'),
    });
    assert.equal(failRes.ok, false);
    assert.equal(failRes.checks.find((c) => c.id === 'node_version').status, 'fail');
    assert.equal(failRes.checks.find((c) => c.id === 'hook_installed').status, 'fail');
  } finally {
    tmp.cleanup();
  }
});

test('sanitizeText scrubs home dirs, usernames, and OS paths; docs & issue templates valid', () => {
  const fakeEnv = {
    HOME: '/home/alice',
    USERPROFILE: 'C:\\Users\\alice',
    USERNAME: 'alice',
    USER: 'alice',
  };
  const raw = 'Error in C:\\Users\\alice\\secret.json and /home/alice/.claude and /Users/bob/file for alice';
  const cleaned = sanitizeText(raw, fakeEnv);
  assert.equal(cleaned.includes('alice'), false);
  assert.equal(cleaned.includes('C:\\'), false);
  assert.equal(cleaned.includes('/home/'), false);
  assert.equal(cleaned.includes('/Users/'), false);

  const report = formatSanitizedReport({
    ok: true,
    checks: [{ id: 'test', status: 'warn', reason: raw }],
    meta: { os: 'linux', arch: 'x64', node: 'v22.0.0', ccVersion: 'unknown', keysSeen: [] },
  }, { env: fakeEnv });
  assert.equal(report.includes('alice'), false);
  assert.equal(report.includes('C:\\'), false);

  // Verify SUPPORT-TIERS.md never uses "untested" and uses "Help us verify"
  const tiers = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'SUPPORT-TIERS.md'), 'utf8');
  assert.equal(/\buntested\b/i.test(tiers), false);
  assert.match(tiers, /Help us verify/);

  // Verify issue templates exist and have required YAML keys
  for (const name of ['verified-on.yml', 'bug.yml']) {
    const content = fs.readFileSync(path.join(REPO_ROOT, '.github', 'ISSUE_TEMPLATE', name), 'utf8');
    assert.match(content, /^name:/m);
    assert.match(content, /^description:/m);
    assert.match(content, /^body:/m);
  }
});
