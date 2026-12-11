import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  parseTranscriptFile,
  classifyVerification,
  modelMatches,
  effortMatches,
} from '../../src/core/transcript.mjs';
import { REPO_ROOT } from '../lib/harness.mjs';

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
