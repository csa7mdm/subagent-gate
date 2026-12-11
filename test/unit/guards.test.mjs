import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, REPO_ROOT } from '../lib/harness.mjs';
import { runDupCheck } from '../../scripts/dup-check.mjs';
import { runLeakGuard } from '../../scripts/leak-guard.mjs';
import { checkWorkflows } from '../../scripts/check-workflows.mjs';

test('dup-check fails on planted 6-line duplicate and planted os.homedir leak, passes on clean repo', () => {
  const tmp = makeTempDir();
  try {
    const srcDir = path.join(tmp.dir, 'src');
    fs.mkdirSync(srcDir, { recursive: true });
    const dupBody = [
      'export function sampleA(x) {',
      '  const a = x + 1;',
      '  const b = a * 2;',
      '  const c = b - 3;',
      '  const d = c + 4;',
      '  const e = d * 5;',
      '  return e;',
      '}',
    ].join('\n');
    fs.writeFileSync(path.join(srcDir, 'a.mjs'), `${dupBody}\n`, 'utf8');
    fs.writeFileSync(path.join(srcDir, 'b.mjs'), `${dupBody.replace('sampleA', 'sampleB')}\nconst h = os.homedir();\n`, 'utf8');

    const res = runDupCheck(tmp.dir);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.startsWith('duplicate_body:')));
    assert.ok(res.errors.some((e) => e.startsWith('platform_leak:')));
  } finally {
    tmp.cleanup();
  }

  const clean = runDupCheck(REPO_ROOT);
  assert.equal(clean.ok, true, JSON.stringify(clean.errors));
});

test('leak-guard fails on planted private path and em-dash, passes on clean repo', () => {
  const tmp = makeTempDir();
  try {
    const docsDir = path.join(tmp.dir, 'docs');
    fs.mkdirSync(docsDir, { recursive: true });
    fs.writeFileSync(
      path.join(docsDir, 'leak.md'),
      'Leaked path C:\\Users\\bob\\secret and em\u2014dash\n',
      'utf8',
    );
    const res = runLeakGuard(tmp.dir);
    assert.equal(res.ok, false);
    assert.ok(res.violations.some((v) => v.startsWith('win_user_path:')));
    assert.ok(res.violations.some((v) => v.startsWith('em_dash:')));
  } finally {
    tmp.cleanup();
  }

  const clean = runLeakGuard(REPO_ROOT);
  assert.equal(clean.ok, true, JSON.stringify(clean.violations));

  const wf = checkWorkflows(REPO_ROOT);
  assert.equal(wf.ok, true, JSON.stringify(wf.errors));
  assert.ok(wf.filesChecked >= 6, `expected >= 6 workflows checked, got ${wf.filesChecked}`);
});
