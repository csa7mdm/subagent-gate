import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, runCli, REPO_ROOT } from '../lib/harness.mjs';
import { toLongPath, normalizeNewlines } from '../../src/core/platform.mjs';

test('portability: handles spaces in paths, CRLF/BOM policy JSON, and non-TTY piped stdin', () => {
  const tmp = makeTempDir('subagent gate space ');
  try {
    const spacedDir = path.join(tmp.dir, 'dir with spaces');
    fs.mkdirSync(spacedDir, { recursive: true });
    const policyPath = path.join(spacedDir, 'routing.json');
    const policyJson = JSON.stringify({
      version: 1,
      verifiedAt: '2026-12-10',
      maxAgeDays: 14,
      tiers: { cheap: 'haiku', mid: 'sonnet', top: 'opus' },
      classes: {
        'read-only': { tier: 'cheap', effort: 'low', agentType: 'mapper' },
        work: { tier: 'mid', effort: 'medium', agentType: 'general-purpose' },
      },
    }, null, 2).replace(/\n/g, '\r\n');
    // Write with UTF-8 BOM + CRLF
    fs.writeFileSync(policyPath, `\ufeff${policyJson}`, 'utf8');

    const env = {
      SUBAGENT_GATE_STATE_DIR: spacedDir,
      SUBAGENT_GATE_CONFIG_DIR: spacedDir,
    };

    const resDeny = runCli(['gate', '--policy', policyPath], {
      stdin: JSON.stringify({ tool_name: 'Agent', tool_input: { prompt: 'search files' } }),
      env,
    });
    assert.equal(resDeny.status, 0, resDeny.stderr);
    const out = JSON.parse(resDeny.stdout);
    assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');

    const resAllow = runCli(['gate', '--policy', policyPath], {
      stdin: JSON.stringify({
        tool_name: 'Agent',
        tool_input: { prompt: 'search files', model: 'haiku', effort: 'low', subagent_type: 'mapper' },
      }),
      env,
    });
    assert.equal(resAllow.status, 0, resAllow.stderr);
    assert.equal(resAllow.stdout, '');

    assert.equal(normalizeNewlines('a\r\nb\rc'), 'a\nb\nc');
    assert.equal(typeof toLongPath(policyPath), 'string');
  } finally {
    tmp.cleanup();
  }
});

test('portability: zero shell-outs or child_process usage in src/ and bin/', () => {
  const violations = [];
  function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile() && e.name.endsWith('.mjs')) {
        const src = fs.readFileSync(full, 'utf8');
        if (/\bnode:child_process\b|\bchild_process\b|\bexecSync\b|\bspawnSync\b/.test(src)) {
          violations.push(path.relative(REPO_ROOT, full));
        }
      }
    }
  }
  walk(path.join(REPO_ROOT, 'src'));
  walk(path.join(REPO_ROOT, 'bin'));
  assert.deepEqual(violations, []);
});
