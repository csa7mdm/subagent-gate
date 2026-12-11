import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, runCli } from '../lib/harness.mjs';
import { getHomeDir } from '../../src/core/platform.mjs';

test('init CLI prints diff without modifying disk and applies only with --apply --yes', () => {
  const tmp = makeTempDir();
  try {
    const settingsPath = path.join(tmp.dir, 'settings.json');
    const dry = runCli(['init', '--settings', settingsPath]);
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /\+\s*"matcher": "Agent"/);
    assert.equal(fs.existsSync(settingsPath), false, 'init without --apply must not write disk');

    const noYes = runCli(['init', '--settings', settingsPath, '--apply']);
    assert.equal(noYes.status, 2, 'init --apply without --yes must refuse');
    assert.equal(fs.existsSync(settingsPath), false);

    const applied = runCli(['init', '--settings', settingsPath, '--apply', '--yes']);
    assert.equal(applied.status, 0, applied.stderr);
    assert.equal(fs.existsSync(settingsPath), true);
    const written = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    assert.equal(written.hooks.PreToolUse[0].matcher, 'Agent');
  } finally {
    tmp.cleanup();
  }
});

test('doctor --report CLI leaks zero home dir, username, or OS paths', () => {
  const tmp = makeTempDir();
  try {
    const env = {
      SUBAGENT_GATE_HOME: tmp.dir,
      SUBAGENT_GATE_STATE_DIR: tmp.dir,
      SUBAGENT_GATE_CONFIG_DIR: tmp.dir,
    };
    const res = runCli(['doctor', '--report'], { env });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /### subagent-gate doctor report \(sanitized\)/);
    assert.match(res.stdout, /Optional issue link/);

    const realHome = getHomeDir(process.env);
    const forbidden = [
      tmp.dir,
      realHome,
      process.env.USERNAME,
      process.env.USER,
      'C:\\',
      '/home/',
      '/Users/',
    ].filter((v) => typeof v === 'string' && v.length >= 2);

    for (const needle of forbidden) {
      assert.equal(
        res.stdout.includes(needle),
        false,
        `doctor --report leaked forbidden token: ${needle}`,
      );
    }
  } finally {
    tmp.cleanup();
  }
});
