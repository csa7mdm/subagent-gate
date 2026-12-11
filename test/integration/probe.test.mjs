import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, runCli } from '../lib/harness.mjs';

test('probe CLI writes keys only with zero canary value leakage', () => {
  const tmp = makeTempDir();
  try {
    const env = { SUBAGENT_GATE_STATE_DIR: tmp.dir, SUBAGENT_GATE_CONFIG_DIR: tmp.dir };
    const canary1 = 'CANARY_SECRET_PROMPT_9f8a7b6c';
    const canary2 = 'CANARY_SECRET_DESC_1a2b3c4d';
    const canary3 = 'CANARY_NESTED_TOKEN_xyz789';
    const payload = {
      tool_name: 'Agent',
      tool_input: {
        description: canary2,
        prompt: canary1,
        model: 'haiku',
        subagent_type: 'mapper',
        nested: { deepSecret: canary3 },
      },
    };

    const res = runCli(['probe', '--cc-version', '2.1.292', '--json'], {
      stdin: JSON.stringify(payload),
      env,
    });
    assert.equal(res.status, 0, res.stderr);

    const capsPath = path.join(tmp.dir, 'capabilities.json');
    assert.equal(fs.existsSync(capsPath), true);
    const rawFile = fs.readFileSync(capsPath, 'utf8');

    assert.equal(rawFile.includes(canary1), false, 'prompt canary leaked to capabilities.json');
    assert.equal(rawFile.includes(canary2), false, 'description canary leaked to capabilities.json');
    assert.equal(rawFile.includes(canary3), false, 'nested canary leaked to capabilities.json');
    assert.equal(rawFile.includes('deepSecret'), false, 'nested key leaked to capabilities.json');
    assert.equal(res.stdout.includes(canary1), false, 'canary leaked to stdout');

    const parsed = JSON.parse(rawFile);
    assert.equal(parsed.ccVersion, '2.1.292');
    assert.equal(parsed.effortSupported, true);
    assert.deepEqual(parsed.keysSeen, ['description', 'model', 'nested', 'prompt', 'subagent_type']);
  } finally {
    tmp.cleanup();
  }
});

test('gate respects capabilities.json version gating and fails soft on corrupt caps', () => {
  const tmp = makeTempDir();
  try {
    const env = { SUBAGENT_GATE_STATE_DIR: tmp.dir, SUBAGENT_GATE_CONFIG_DIR: tmp.dir };
    const payloadNoEffort = JSON.stringify({
      tool_name: 'Agent',
      tool_input: {
        description: 'implement parser',
        prompt: 'implement the parser fix',
        model: 'sonnet',
        subagent_type: 'general-purpose',
      },
    });

    // 1. Version 2.1.291 without effort key -> effort NOT enforced -> allow
    const probeOld = runCli(['probe', '--cc-version', '2.1.291'], {
      stdin: JSON.stringify({ tool_name: 'Agent', tool_input: { model: 'sonnet', prompt: 'x' } }),
      env,
    });
    assert.equal(probeOld.status, 0);
    const gateOld = runCli(['gate'], { stdin: payloadNoEffort, env });
    assert.equal(gateOld.status, 0);
    assert.equal(gateOld.stdout, '', '2.1.291 should not enforce effort');

    // 2. Version 2.1.292 -> effort enforced -> deny missing effort
    const probeNew = runCli(['probe', '--cc-version', '2.1.292'], {
      stdin: JSON.stringify({ tool_name: 'Agent', tool_input: { model: 'sonnet', prompt: 'x' } }),
      env,
    });
    assert.equal(probeNew.status, 0);
    const gateNew = runCli(['gate'], { stdin: payloadNoEffort, env });
    assert.equal(gateNew.status, 0);
    const outNew = JSON.parse(gateNew.stdout);
    assert.equal(outNew.hookSpecificOutput.permissionDecision, 'deny');
    assert.match(outNew.hookSpecificOutput.permissionDecisionReason, /effort/);

    // 3. Corrupt capabilities.json -> fail-soft (do not enforce effort)
    fs.writeFileSync(path.join(tmp.dir, 'capabilities.json'), '{broken json', 'utf8');
    const gateCorrupt = runCli(['gate'], { stdin: payloadNoEffort, env });
    assert.equal(gateCorrupt.status, 0);
    assert.equal(gateCorrupt.stdout, '', 'corrupt capabilities.json must fail-soft');
  } finally {
    tmp.cleanup();
  }
});
