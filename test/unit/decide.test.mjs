import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { REPO_ROOT } from '../lib/harness.mjs';
import { readJsonFile } from '../../src/core/validate.mjs';
import { decide, DEFAULT_POLICY } from '../../src/core/decide.mjs';
import { parseHookInput, formatHookOutput, MAX_STDIN_BYTES } from '../../src/adapters/claude-code.mjs';

const CORPUS = readJsonFile(path.join(REPO_ROOT, 'test', 'fixtures', 'payloads', 'gate-corpus.json'));

for (const tc of CORPUS) {
  test(`decide corpus: ${tc.name}`, () => {
    const res = decide(tc.payload, DEFAULT_POLICY, tc.caps);
    assert.equal(res.allow, tc.expectAllow);
    if (!tc.expectAllow) {
      assert.match(res.reason, /spawn NOT started/);
      assert.ok(res.suggestion.model && res.suggestion.effort && res.suggestion.subagent_type);
      if (tc.expectMissing) {
        assert.deepEqual(res.missing, tc.expectMissing);
      }
      const out = JSON.parse(formatHookOutput(res));
      assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse');
      assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
      assert.match(out.hookSpecificOutput.permissionDecisionReason, /spawn NOT started/);
    } else {
      assert.equal(formatHookOutput(res), '');
    }
  });
}

test('claude-code adapter fails open on empty, malformed, and oversized stdin', () => {
  assert.equal(parseHookInput('').ok, false);
  assert.equal(parseHookInput('{not-json').ok, false);
  assert.equal(parseHookInput('[]').ok, false);
  const giant = 'a'.repeat(MAX_STDIN_BYTES + 10);
  assert.equal(parseHookInput(giant).reason, 'oversized_stdin');
});
