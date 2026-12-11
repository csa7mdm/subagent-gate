import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  parseSemver,
  compareSemver,
  semverGte,
  isEffortEnforced,
  extractToolInputKeys,
  loadCapabilities,
  recordProbeObservation,
} from '../../src/core/caps.mjs';
import { makeTempDir, createFakeClock } from '../lib/harness.mjs';

test('semver parsing and version matrix for effort gating', () => {
  assert.deepEqual(parseSemver('2.1.292'), { major: 2, minor: 1, patch: 292 });
  assert.deepEqual(parseSemver('v2.2.0-beta.1'), { major: 2, minor: 2, patch: 0 });
  assert.equal(parseSemver('unknown'), null);
  assert.equal(parseSemver('garbage!!'), null);
  assert.equal(parseSemver(''), null);
  assert.equal(parseSemver(null), null);

  assert.equal(compareSemver('2.1.291', '2.1.292'), -1);
  assert.equal(compareSemver('2.1.292', '2.1.292'), 0);
  assert.equal(compareSemver('2.2.0', '2.1.292'), 1);
  assert.equal(compareSemver('unknown', '2.1.292'), null);

  assert.equal(semverGte('2.1.291', '2.1.292'), false);
  assert.equal(semverGte('2.1.292', '2.1.292'), true);
  assert.equal(semverGte('2.2.0', '2.1.292'), true);
  assert.equal(semverGte('unknown', '2.1.292'), false);
  assert.equal(semverGte('garbage', '2.1.292'), false);

  assert.equal(isEffortEnforced({ ccVersion: '2.1.291', keysSeen: ['model', 'prompt'] }), false);
  assert.equal(isEffortEnforced({ ccVersion: '2.1.292', keysSeen: ['model', 'prompt'] }), true);
  assert.equal(isEffortEnforced({ ccVersion: '2.2.0', keysSeen: [] }), true);
  assert.equal(isEffortEnforced({ ccVersion: 'unknown', keysSeen: ['model'] }), false);
  assert.equal(isEffortEnforced({ ccVersion: 'garbage', keysSeen: [] }), false);
  assert.equal(isEffortEnforced({ ccVersion: null, keysSeen: [] }), false);
  assert.equal(isEffortEnforced({ ccVersion: '2.1.291', keysSeen: ['effort', 'model'] }), true);
  assert.equal(isEffortEnforced({ ccVersion: 'unknown', keysSeen: ['effort'] }), true);
});

test('extractToolInputKeys records only top-level keys and zero values', () => {
  const payload = {
    tool_name: 'Agent',
    tool_input: {
      prompt: 'SECRET_CANARY_PROMPT',
      description: 'SECRET_CANARY_DESC',
      nested: { innerKey: 'SECRET_NESTED_VAL' },
      model: 'haiku',
    },
  };
  const keys = extractToolInputKeys(payload);
  assert.deepEqual(keys, ['description', 'model', 'nested', 'prompt']);
  const serialized = JSON.stringify(keys);
  assert.equal(serialized.includes('SECRET_'), false);
  assert.equal(serialized.includes('innerKey'), false);
});

test('loadCapabilities fails soft on missing and corrupt capabilities.json', () => {
  const tmp = makeTempDir();
  try {
    const missingPath = path.join(tmp.dir, 'missing.json');
    const resMissing = loadCapabilities(missingPath);
    assert.equal(resMissing.ok, true);
    assert.equal(resMissing.missing, true);
    assert.equal(resMissing.caps.effortSupported, false);
    assert.equal(isEffortEnforced(resMissing.caps), false);

    const corruptPath = path.join(tmp.dir, 'corrupt.json');
    fs.writeFileSync(corruptPath, '{not valid json', 'utf8');
    const resCorrupt = loadCapabilities(corruptPath);
    assert.equal(resCorrupt.ok, false);
    assert.equal(resCorrupt.corrupt, true);
    assert.equal(resCorrupt.caps.effortSupported, false);

    const badSchemaPath = path.join(tmp.dir, 'bad-schema.json');
    fs.writeFileSync(badSchemaPath, JSON.stringify({ ccVersion: 123, keysSeen: 'oops' }), 'utf8');
    const resBad = loadCapabilities(badSchemaPath);
    assert.equal(resBad.ok, false);
    assert.equal(resBad.corrupt, true);
    assert.equal(resBad.caps.effortSupported, false);
  } finally {
    tmp.cleanup();
  }
});

test('recordProbeObservation merges keysSeen across runs and preserves firstSeen', () => {
  const tmp = makeTempDir();
  try {
    const clock = createFakeClock(Date.parse('2026-12-10T10:00:00.000Z'));
    const capsPath = path.join(tmp.dir, 'capabilities.json');

    const first = recordProbeObservation(
      { tool_name: 'Agent', tool_input: { prompt: 'hello', model: 'haiku' } },
      { capsPath, ccVersion: '2.1.291', now: clock.now },
    );
    assert.deepEqual(first.keysSeen, ['model', 'prompt']);
    assert.equal(first.effortSupported, false);
    assert.equal(first.firstSeen, '2026-12-10T10:00:00.000Z');

    clock.advance(60_000);
    const second = recordProbeObservation(
      { tool_name: 'Agent', tool_input: { description: 'scan', effort: 'low' } },
      { capsPath, ccVersion: '2.1.291', now: clock.now },
    );
    assert.deepEqual(second.keysSeen, ['description', 'effort', 'model', 'prompt']);
    assert.equal(second.effortSupported, true);
    assert.equal(second.firstSeen, '2026-12-10T10:00:00.000Z');
  } finally {
    tmp.cleanup();
  }
});
