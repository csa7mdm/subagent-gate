import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, createFakeClock, runCli, REPO_ROOT } from '../lib/harness.mjs';
import { getHomeDir, getConfigDir, getStateDir, normalizeNewlines, isSubPath } from '../../src/core/platform.mjs';
import { parseJsonSafe, validateSchema, parseArgs, writeJsonAtomic, readJsonFile } from '../../src/core/validate.mjs';
import { appendLogEntry, readLogEntries, countRecentDenials, sanitizeLogField } from '../../src/core/log.mjs';
import { runDupCheck } from '../../scripts/dup-check.mjs';

test('package.json has zero dependencies and Node >= 20 engine', () => {
  const pkg = readJsonFile(path.join(REPO_ROOT, 'package.json'));
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(pkg.optionalDependencies, undefined);
  assert.match(pkg.engines.node, />=20/);
});

test('platform helpers respect overrides and normalize newlines', () => {
  const tmp = makeTempDir();
  try {
    const env = { SUBAGENT_GATE_HOME: tmp.dir };
    assert.equal(getHomeDir(env), path.resolve(tmp.dir));
    assert.ok(getConfigDir({ SUBAGENT_GATE_CONFIG_DIR: tmp.dir }) === path.resolve(tmp.dir));
    assert.ok(getStateDir({ SUBAGENT_GATE_STATE_DIR: tmp.dir }) === path.resolve(tmp.dir));
    assert.equal(normalizeNewlines('a\r\nb\rc'), 'a\nb\nc');
    assert.equal(isSubPath(tmp.dir, path.join(tmp.dir, 'sub', 'a.json')), true);
    assert.equal(isSubPath(tmp.dir, path.resolve(tmp.dir, '..', 'escape.json')), false);
  } finally {
    tmp.cleanup();
  }
});

test('validate helpers strip BOM, block __proto__, validate schema, and parse args', () => {
  const parsed = parseJsonSafe('\uFEFF{"ok":true,"__proto__":{"polluted":1},"nested":{"constructor":"x","a":2}}');
  assert.equal(parsed.ok, true);
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed.nested, 'constructor'), false);

  const schema = {
    type: 'object',
    required: ['name', 'count'],
    additionalProperties: false,
    properties: {
      name: { type: 'string', minLength: 1 },
      count: { type: 'integer', minimum: 0 },
    },
  };
  assert.deepEqual(validateSchema({ name: 'a', count: 1 }, schema), []);
  assert.ok(validateSchema({ name: '', count: -1, extra: true }, schema).length >= 3);

  const args = parseArgs(['--dry-run', '--policy', 'p.json', '--mode=fast', 'pos1']);
  assert.equal(args.flags['dry-run'], true);
  assert.equal(args.flags.policy, 'p.json');
  assert.equal(args.flags.mode, 'fast');
  assert.deepEqual(args.positionals, ['pos1']);
});

test('log append, sanitize, rotate, and recent denial counting work with fake clock', () => {
  const tmp = makeTempDir();
  const clock = createFakeClock();
  try {
    const logPath = path.join(tmp.dir, 'decisions.jsonl');
    const clean = sanitizeLogField('line1\n\x1b[31mred\x1b[0m\r\nline2');
    assert.equal(clean, 'line1 red line2');

    assert.equal(appendLogEntry(logPath, { event: 'deny', signature: 'sig-a' }, { now: clock.now }).ok, true);
    clock.advance(60_000);
    assert.equal(appendLogEntry(logPath, { event: 'deny', signature: 'sig-a' }, { now: clock.now }).ok, true);
    assert.equal(countRecentDenials(logPath, 'sig-a', 10 * 60_000, clock.now()), 2);

    clock.advance(11 * 60_000);
    assert.equal(countRecentDenials(logPath, 'sig-a', 10 * 60_000, clock.now()), 0);

    // Rotation check
    assert.equal(appendLogEntry(logPath, { event: 'allow' }, { maxBytes: 10, now: clock.now }).ok, true);
    assert.equal(fs.existsSync(`${logPath}.1`), true);

    const items = [...readLogEntries(logPath)];
    assert.equal(items.length, 1);
    assert.equal(items[0].entry.event, 'allow');

    // Atomic JSON round-trip
    const jsonPath = path.join(tmp.dir, 'sub', 'cfg.json');
    writeJsonAtomic(jsonPath, { v: 1 });
    assert.deepEqual(readJsonFile(jsonPath), { v: 1 });
  } finally {
    tmp.cleanup();
  }
});

test('CLI --help exits 0 and unknown command exits 2', () => {
  const help = runCli(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /subagent-gate v0\.1\.0/);

  const unk = runCli(['nonexistent']);
  assert.equal(unk.status, 2);
  assert.match(unk.stderr, /unknown_command/);
});

test('dup-check passes on foundation files', () => {
  const res = runDupCheck(REPO_ROOT);
  assert.equal(res.ok, true, JSON.stringify(res.errors));
});
