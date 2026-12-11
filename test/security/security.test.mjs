import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { isSubPath } from '../../src/core/platform.mjs';
import { sanitizeLogField } from '../../src/core/log.mjs';
import { parseJsonSafe } from '../../src/core/validate.mjs';
import { decide } from '../../src/core/decide.mjs';
import { checkWorkflows, checkWorkflowContent } from '../../scripts/check-workflows.mjs';
import { REPO_ROOT } from '../lib/harness.mjs';
import { readJsonFile } from '../../src/core/validate.mjs';

test('security: path traversal, log injection, prototype pollution, ReDoS cap, zero-deps, and workflow linter', () => {
  // 1. Path traversal guard
  const root = path.resolve(REPO_ROOT, 'src');
  assert.equal(isSubPath(root, path.join(root, 'core', 'decide.mjs')), true);
  assert.equal(isSubPath(root, path.join(root, '..', 'package.json')), false);

  // 2. Log injection (ANSI + newlines stripped)
  const injected = sanitizeLogField('hello\x1b[31mRED\x1b[0m\r\n{"event":"forged"}');
  assert.equal(injected.includes('\x1b'), false);
  assert.equal(injected.includes('\n'), false);
  assert.equal(injected.includes('\r'), false);

  // 3. Prototype pollution blocked
  const parsed = parseJsonSafe('{"__proto__":{"polluted":true},"constructor":{"bad":1},"ok":1}');
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, 'constructor'), false);
  assert.equal(parsed.ok, 1);

  // 4. ReDoS cap (< 50 ms on 256 KiB hostile prompt)
  const start = performance.now();
  const dec = decide({
    tool_name: 'Agent',
    tool_input: { prompt: `${'a'.repeat(256 * 1024)} search` },
  });
  const elapsed = performance.now() - start;
  assert.equal(dec.allow, false);
  assert.ok(elapsed < 50, `decide took ${elapsed.toFixed(2)}ms (>= 50ms)`);

  // 5. Zero dependencies
  const pkg = readJsonFile(path.join(REPO_ROOT, 'package.json'));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);

  // 6. Workflow linter catches unpinned action & missing permissions, and passes on repo workflows
  const badWf = checkWorkflowContent('bad.yml', 'name: Bad\non: push\njobs:\n  a:\n    steps:\n      - uses: actions/checkout@v4\n');
  assert.ok(badWf.some((e) => e.includes('missing_top_level_permissions_read_all')));
  assert.ok(badWf.some((e) => e.includes('unpinned_action')));

  const repoWf = checkWorkflows(REPO_ROOT);
  assert.equal(repoWf.ok, true, `workflow errors: ${repoWf.errors.join(', ')}`);
});
