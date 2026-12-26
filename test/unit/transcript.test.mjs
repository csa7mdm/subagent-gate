import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  parseTranscriptFile,
  classifyVerification,
  modelMatches,
  effortMatches,
  verifyTranscripts,
} from '../../src/core/transcript.mjs';
import { appendLogEntry } from '../../src/core/log.mjs';
import { REPO_ROOT, makeTempDir, buildFakeTranscript } from '../lib/harness.mjs';

const FIXTURES = path.join(REPO_ROOT, 'test', 'fixtures', 'transcripts');

test('parseTranscriptFile handles match, mismatch, missing-field, and truncated fixtures', () => {
  const m = parseTranscriptFile(path.join(FIXTURES, 'match.jsonl'));
  assert.equal(m.ok, true);
  assert.equal(m.id, 'agent-match-1');
  assert.equal(m.served.model, 'claude-haiku-4-5-20251001');
  assert.equal(m.served.effort, 'low');
  assert.equal(m.usage.inputTokens, 1200);
  assert.equal(m.usage.outputTokens, 300);
  assert.equal(m.usage.cacheReadTokens, null);

  const mm = parseTranscriptFile(path.join(FIXTURES, 'mismatch.jsonl'));
  assert.equal(mm.ok, true);
  assert.equal(mm.served.model, 'claude-opus-4-6');
  assert.equal(mm.served.effort, 'high');

  const mf = parseTranscriptFile(path.join(FIXTURES, 'missing-field.jsonl'));
  assert.equal(mf.ok, true);
  assert.equal(mf.served.model, 'claude-haiku-4-5-20251001');
  assert.equal(mf.served.effort, null);

  const tr = parseTranscriptFile(path.join(FIXTURES, 'truncated.jsonl'));
  assert.equal(tr.ok, true);
  assert.equal(tr.truncatedLines, 1);
  assert.equal(tr.served.model, null);
  assert.equal(tr.served.effort, null);
});

test('classifyVerification separates match, mismatch, and unknown without guessing', () => {
  assert.equal(modelMatches('haiku', 'claude-haiku-4-5-20251001'), true);
  assert.equal(modelMatches('haiku', 'claude-opus-4-6'), false);
  assert.equal(effortMatches('low', 'low'), true);
  assert.equal(effortMatches('low', 'high'), false);

  assert.equal(
    classifyVerification({ model: 'haiku', effort: 'low' }, { model: 'claude-haiku-4-5-20251001', effort: 'low' }),
    'match',
  );
  assert.equal(
    classifyVerification({ model: 'haiku', effort: 'low' }, { model: 'claude-opus-4-6', effort: 'high' }),
    'mismatch',
  );
  assert.equal(
    classifyVerification({ model: 'haiku', effort: 'low' }, { model: 'claude-haiku-4-5-20251001', effort: null }),
    'unknown',
  );
  assert.equal(
    classifyVerification({ model: 'haiku', effort: 'low' }, { model: null, effort: null }, { truncatedLines: 1 }),
    'unknown',
  );
  assert.equal(
    classifyVerification({ model: null, effort: null }, { model: 'claude-haiku-4-5-20251001', effort: 'low' }),
    'unknown',
  );
});

test('verifyTranscripts skips malformed JSONL transcript lines gracefully without crashing', () => {
  const tmp = makeTempDir();
  try {
    const subDir = path.join(tmp.dir, 'proj', 'sess1', 'subagents');
    fs.mkdirSync(subDir, { recursive: true });
    const logPath = path.join(tmp.dir, 'decisions.jsonl');

    appendLogEntry(logPath, { event: 'allow', model: 'haiku', effort: 'low', signature: 'sig-mixed' });
    appendLogEntry(logPath, { event: 'allow', model: 'haiku', effort: 'low', signature: 'sig-corrupt' });

    // Mixed valid and malformed lines (bad JSON, JSON primitives, arrays)
    const mixedContent = [
      '{not valid json',
      'null',
      '[1, 2, 3]',
      '"plain string"',
      buildFakeTranscript([
        { agentId: 'a-mixed', signature: 'sig-mixed', message: { model: 'claude-haiku-4-5-20251001' }, effort: 'low' },
      ]).trimEnd(),
      '{"type":"assistant","message":',
    ].join('\n') + '\n';
    fs.writeFileSync(path.join(subDir, '01-mixed.jsonl'), mixedContent, 'utf8');

    // Entirely malformed transcript file (fail-open -> unknown, no crash)
    fs.writeFileSync(
      path.join(subDir, '02-corrupt.jsonl'),
      '{broken\nnot-json\n42\n[]\n',
      'utf8',
    );

    const parsedMixed = parseTranscriptFile(path.join(subDir, '01-mixed.jsonl'));
    assert.equal(parsedMixed.ok, true);
    assert.equal(parsedMixed.validLines, 1);
    assert.equal(parsedMixed.truncatedLines, 5);
    assert.equal(parsedMixed.served.model, 'claude-haiku-4-5-20251001');
    assert.equal(parsedMixed.served.effort, 'low');

    const report = verifyTranscripts({ dir: tmp.dir, logPath });
    assert.equal(report.checked, 2);
    assert.equal(report.matched, 1);
    assert.equal(report.mismatched, 0);
    assert.equal(report.unknown, 1);
    assert.equal(report.items[0].id, 'a-mixed');
    assert.equal(report.items[0].status, 'match');
    assert.equal(report.items[1].id, '02-corrupt');
    assert.equal(report.items[1].status, 'unknown');
  } finally {
    tmp.cleanup();
  }
});
