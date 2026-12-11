import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, runCli } from '../lib/harness.mjs';
import { MAX_STDIN_BYTES } from '../../src/adapters/claude-code.mjs';

test('fail-open proof: gate exits 0 with empty stdout/stderr under corrupt policy, corrupt caps, unwritable log, and >1 MiB stdin', () => {
  const tmp = makeTempDir();
  try {
    const corruptPolicy = path.join(tmp.dir, 'bad-policy.json');
    fs.writeFileSync(corruptPolicy, '{broken policy', 'utf8');

    const corruptCaps = path.join(tmp.dir, 'bad-caps.json');
    fs.writeFileSync(corruptCaps, '{broken caps', 'utf8');

    // Point --log to a directory so appendFileSync fails with EISDIR (simulates unwritable/full-disk log)
    const dirAsLog = path.join(tmp.dir, 'unwritable-log-dir');
    fs.mkdirSync(dirAsLog, { recursive: true });

    const env = {
      SUBAGENT_GATE_STATE_DIR: tmp.dir,
      SUBAGENT_GATE_CONFIG_DIR: tmp.dir,
    };

    // 1. Corrupt policy + corrupt caps + unwritable log with compliant payload -> exit 0, empty stdout/stderr
    const res1 = runCli(['gate', '--policy', corruptPolicy, '--caps', corruptCaps, '--log', dirAsLog], {
      stdin: JSON.stringify({
        tool_name: 'Agent',
        tool_input: { prompt: 'fix bug', model: 'sonnet', subagent_type: 'general-purpose' },
      }),
      env,
    });
    assert.equal(res1.status, 0);
    assert.equal(res1.stdout, '');
    assert.equal(res1.stderr, '');

    // 2. Oversized > 1 MiB stdin + unwritable log -> exit 0, empty stdout/stderr
    const huge = JSON.stringify({
      tool_name: 'Agent',
      tool_input: { prompt: 'a'.repeat(MAX_STDIN_BYTES + 4096) },
    });
    const res2 = runCli(['gate', '--log', dirAsLog], { stdin: huge, env });
    assert.equal(res2.status, 0);
    assert.equal(res2.stdout, '');
    assert.equal(res2.stderr, '');

    // 3. Empty and malformed stdin -> exit 0, empty stdout/stderr
    for (const raw of ['', '   ', '{not-json', 'null', '[]']) {
      const res = runCli(['gate', '--log', dirAsLog], { stdin: raw, env });
      assert.equal(res.status, 0);
      assert.equal(res.stdout, '');
      assert.equal(res.stderr, '');
    }
  } finally {
    tmp.cleanup();
  }
});
