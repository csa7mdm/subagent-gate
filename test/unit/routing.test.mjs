import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, createFakeClock, runCli } from '../lib/harness.mjs';
import { loadPreset, validateRoutingPolicy, mergePolicy, checkStaleness, loadRouting } from '../../src/core/routing.mjs';
import { decide } from '../../src/core/decide.mjs';

test('all 3 bundled presets pass routing.schema.json validation', () => {
  for (const name of ['cheap', 'balanced', 'quality']) {
    const p = loadPreset(name);
    const errs = validateRoutingPolicy(p);
    assert.deepEqual(errs, [], `${name} preset schema errors: ${errs.join('; ')}`);
    assert.equal(p.preset, name);
  }
});

test('merge precedence: preset < user < repo override with allowList union', () => {
  const tmp = makeTempDir();
  try {
    const cfgDir = path.join(tmp.dir, 'cfg');
    const repoDir = path.join(tmp.dir, 'repo');
    fs.mkdirSync(cfgDir, { recursive: true });
    fs.mkdirSync(repoDir, { recursive: true });

    fs.writeFileSync(path.join(cfgDir, 'routing.json'), JSON.stringify({
      tiers: { cheap: 'custom-user-cheap' },
      allowList: ['user-agent'],
    }));
    fs.writeFileSync(path.join(repoDir, '.subagent-gate.json'), JSON.stringify({
      tiers: { mid: 'future-repo-model-99' },
      allowList: ['repo-agent'],
    }));

    const loaded = loadRouting({
      env: { SUBAGENT_GATE_CONFIG_DIR: cfgDir },
      cwd: repoDir,
      nowMs: Date.parse('2026-12-12T00:00:00Z'),
    });
    assert.deepEqual(loaded.sources, ['preset:balanced', 'user', 'repo']);
    assert.equal(loaded.policy.tiers.cheap, 'custom-user-cheap');
    assert.equal(loaded.policy.tiers.mid, 'future-repo-model-99');
    assert.equal(loaded.policy.tiers.top, 'opus');
    assert.deepEqual(loaded.policy.allowList, ['user-agent', 'repo-agent']);
    assert.equal(loaded.stale, false);

    // Unknown model name passes decide
    const dec = decide({
      tool_name: 'Agent',
      tool_input: { model: 'unlisted-new-model-v9', effort: 'low', subagent_type: 'mapper', prompt: 'search files' },
    }, loaded.policy, { effortSupported: true });
    assert.equal(dec.allow, true);
  } finally {
    tmp.cleanup();
  }
});

test('staleness warns without blocking and manifestNewer triggers stale', () => {
  const p = loadPreset('balanced');
  const freshClock = createFakeClock(Date.parse('2026-12-15T00:00:00Z'));
  assert.equal(checkStaleness(p, { nowMs: freshClock.now() }).stale, false);

  const staleClock = createFakeClock(Date.parse('2027-01-10T00:00:00Z'));
  const st = checkStaleness(p, { nowMs: staleClock.now() });
  assert.equal(st.stale, true);
  assert.match(st.staleReason, /policy_age_/);

  const mf = checkStaleness(p, { nowMs: freshClock.now(), manifestNewer: true });
  assert.equal(mf.stale, true);
  assert.equal(mf.staleReason, 'newer_manifest_available');

  // Stale policy still allows compliant calls
  const dec = decide({
    tool_name: 'Agent',
    tool_input: { model: 'haiku', effort: 'low', subagent_type: 'mapper', prompt: 'search' },
  }, p, { effortSupported: true }, { stale: true });
  assert.equal(dec.allow, true);
});

test('prototype pollution in override JSON is stripped and corrupt repo override fails open', () => {
  const base = loadPreset('balanced');
  const merged = mergePolicy(base, JSON.parse('{"__proto__":{"pwned":true},"tiers":{"cheap":"x"}}'));
  assert.equal(({}).pwned, undefined);
  assert.equal(merged.tiers.cheap, 'x');

  const tmp = makeTempDir();
  try {
    fs.writeFileSync(path.join(tmp.dir, '.subagent-gate.json'), '{broken json');
    const loaded = loadRouting({ cwd: tmp.dir, env: { SUBAGENT_GATE_CONFIG_DIR: tmp.dir } });
    assert.equal(loaded.policy.preset, 'balanced');
    assert.ok(loaded.warnings.some((w) => w.startsWith('repo_read_error:')));

    // Integration: gate CLI uses repo override
    fs.writeFileSync(path.join(tmp.dir, '.subagent-gate.json'), JSON.stringify({
      tiers: { cheap: 'brand-new-cheap-tier' },
    }));
    const res = runCli(['gate'], {
      cwd: tmp.dir,
      env: { SUBAGENT_GATE_STATE_DIR: tmp.dir, SUBAGENT_GATE_CONFIG_DIR: tmp.dir },
      stdin: JSON.stringify({ tool_name: 'Agent', tool_input: { prompt: 'search repo' } }),
    });
    assert.equal(res.status, 0);
    const out = JSON.parse(res.stdout);
    assert.match(out.hookSpecificOutput.permissionDecisionReason, /brand-new-cheap-tier/);
  } finally {
    tmp.cleanup();
  }
});
