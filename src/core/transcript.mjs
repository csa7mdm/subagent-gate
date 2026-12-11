import fs from 'node:fs';
import path from 'node:path';
import { getClaudeProjectsDir, isSubPath, normalizeNewlines } from './platform.mjs';
import { isSymlinkSafe, parseJsonSafe } from './validate.mjs';
import { readLogEntries } from './log.mjs';

const MAX_WALK_DEPTH = 6;
const KNOWN_ALIASES = new Set(['haiku', 'sonnet', 'opus']);

export function discoverTranscriptFiles(baseDir) {
  const files = [];
  let skippedSymlinks = 0;

  if (!baseDir || !fs.existsSync(baseDir)) {
    return { files, skippedSymlinks };
  }
  const rootAbs = path.resolve(baseDir);
  if (!isSymlinkSafe(rootAbs)) {
    return { files, skippedSymlinks: 1 };
  }

  function walk(dir, depth) {
    if (depth > MAX_WALK_DEPTH) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink() || !isSymlinkSafe(full)) {
        skippedSymlinks++;
        continue;
      }
      if (!isSubPath(rootAbs, full)) {
        skippedSymlinks++;
        continue;
      }
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
        files.push(full);
      }
    }
  }

  walk(rootAbs, 0);
  files.sort();
  return { files, skippedSymlinks };
}

function pickString(val) {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
}

function pickNumber(val) {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

export function parseTranscriptFile(filePath) {
  if (!filePath || !isSymlinkSafe(filePath)) {
    return { ok: false, reason: 'symlink_refused', id: path.basename(String(filePath || ''), '.jsonl') };
  }
  let raw;
  try {
    raw = normalizeNewlines(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    return { ok: false, reason: err?.code || 'read_error', id: path.basename(filePath, '.jsonl') };
  }

  const lines = raw.split('\n');
  let id = path.basename(filePath, '.jsonl');
  let servedModel = null;
  let servedEffort = null;
  let signature = null;
  let validLines = 0;
  let truncatedLines = 0;
  let inputTokens = null;
  let outputTokens = null;
  let cacheReadTokens = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let rec;
    try {
      rec = parseJsonSafe(trimmed);
    } catch {
      truncatedLines++;
      continue;
    }
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
      truncatedLines++;
      continue;
    }
    validLines++;

    const recId = pickString(rec.agentId) || pickString(rec.sessionId) || pickString(rec.id);
    if (recId) id = recId;
    const recSig = pickString(rec.signature);
    if (recSig) signature = recSig;

    const model = pickString(rec.message?.model) || pickString(rec.served?.model) || pickString(rec.model);
    if (model) servedModel = model;

    const effort = pickString(rec.effort)
      || pickString(rec.message?.effort)
      || pickString(rec.thinking?.effort)
      || pickString(rec.served?.effort);
    if (effort) servedEffort = effort;

    const usage = rec.message?.usage || rec.usage;
    if (usage && typeof usage === 'object') {
      const inp = pickNumber(usage.input_tokens);
      const out = pickNumber(usage.output_tokens);
      const cache = pickNumber(usage.cache_read_input_tokens);
      if (inp !== null) inputTokens = (inputTokens ?? 0) + inp;
      if (out !== null) outputTokens = (outputTokens ?? 0) + out;
      if (cache !== null) cacheReadTokens = (cacheReadTokens ?? 0) + cache;
    }
  }

  return {
    ok: true,
    id,
    file: filePath,
    signature,
    served: { model: servedModel, effort: servedEffort },
    usage: {
      inputTokens,
      outputTokens,
      cacheReadTokens,
    },
    validLines,
    truncatedLines,
  };
}

export function modelMatches(requestedModel, servedModel) {
  if (!requestedModel || !servedModel) return null;
  const req = requestedModel.trim().toLowerCase();
  const srv = servedModel.trim().toLowerCase();
  if (req === srv) return true;
  if (KNOWN_ALIASES.has(req)) {
    return srv.includes(req);
  }
  return false;
}

export function effortMatches(requestedEffort, servedEffort) {
  if (!requestedEffort || !servedEffort) return null;
  return requestedEffort.trim().toLowerCase() === servedEffort.trim().toLowerCase();
}

export function classifyVerification(requested, served, opts = {}) {
  const reqModel = pickString(requested?.model);
  const reqEffort = pickString(requested?.effort);
  const srvModel = pickString(served?.model);
  const srvEffort = pickString(served?.effort);

  if (!reqModel && !reqEffort) return 'unknown';

  const mMatch = modelMatches(reqModel, srvModel);
  if (mMatch === false) return 'mismatch';

  const eMatch = effortMatches(reqEffort, srvEffort);
  if (eMatch === false) return 'mismatch';

  if (reqModel && srvModel === null) return 'unknown';
  if (reqEffort && srvEffort === null) return 'unknown';
  if (opts.truncatedLines > 0 && (srvModel === null || (reqEffort && srvEffort === null))) {
    return 'unknown';
  }

  return 'match';
}

export function verifyTranscripts(opts = {}) {
  const dir = opts.dir || getClaudeProjectsDir(opts.env);
  const { files: rawFiles, skippedSymlinks } = discoverTranscriptFiles(dir);
  const resolvedLog = opts.logPath ? path.resolve(opts.logPath) : null;
  const files = resolvedLog ? rawFiles.filter((f) => path.resolve(f) !== resolvedLog) : rawFiles;

  const allowEntries = [];
  if (opts.logPath) {
    for (const item of readLogEntries(opts.logPath)) {
      if (!item.ok) continue;
      const e = item.entry;
      if (e.event === 'allow' || e.event === 'allow_loop_break') {
        allowEntries.push(e);
      }
    }
  }

  const usedLogIndexes = new Set();
  const items = [];
  let matched = 0;
  let mismatched = 0;
  let unknown = 0;

  for (const file of files) {
    const parsed = parseTranscriptFile(file);
    if (!parsed.ok) {
      unknown++;
      items.push({
        id: parsed.id,
        requested: { model: null, effort: null },
        served: { model: null, effort: null },
        status: 'unknown',
      });
      continue;
    }

    let logIdx = -1;
    if (parsed.signature) {
      logIdx = allowEntries.findIndex((e, idx) => !usedLogIndexes.has(idx) && e.signature === parsed.signature);
    }
    if (logIdx === -1) {
      logIdx = allowEntries.findIndex((_, idx) => !usedLogIndexes.has(idx));
    }

    let requested = { model: null, effort: null };
    if (logIdx !== -1) {
      usedLogIndexes.add(logIdx);
      const entry = allowEntries[logIdx];
      requested = {
        model: pickString(entry.model),
        effort: pickString(entry.effort),
      };
    }

    const status = classifyVerification(requested, parsed.served, {
      truncatedLines: parsed.truncatedLines,
    });
    if (status === 'match') matched++;
    else if (status === 'mismatch') mismatched++;
    else unknown++;

    items.push({
      id: parsed.id,
      requested,
      served: parsed.served,
      status,
    });
  }

  return {
    checked: items.length,
    matched,
    mismatched,
    unknown,
    skippedSymlinks,
    items,
  };
}
