import fs from 'node:fs';
import path from 'node:path';
import { normalizeNewlines } from './platform.mjs';
import { parseJsonSafe, isSymlinkSafe } from './validate.mjs';

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const ANSI_RE = /\x1b(?:\[[0-9;]*[A-Za-z]|\][^\x07\x1b]*(?:\x07|\x1b\\))/g;

export function sanitizeLogField(value) {
  if (typeof value === 'string') {
    return value.replace(ANSI_RE, '').replace(/[\r\n\t]+/g, ' ').slice(0, 512);
  }
  if (Array.isArray(value)) return value.map(sanitizeLogField);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = sanitizeLogField(v);
    }
    return out;
  }
  return value;
}

export function appendLogEntry(logPath, entry, opts = {}) {
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const now = opts.now ? opts.now() : Date.now();
  try {
    const dir = path.dirname(logPath);
    fs.mkdirSync(dir, { recursive: true });
    if (!isSymlinkSafe(dir) || !isSymlinkSafe(logPath)) {
      return { ok: false, reason: 'symlink_refused' };
    }
    try {
      const st = fs.statSync(logPath);
      if (st.size >= maxBytes) {
        const rotated = `${logPath}.1`;
        if (isSymlinkSafe(rotated)) {
          fs.renameSync(logPath, rotated);
        }
      }
    } catch (err) {
      if (!err || err.code !== 'ENOENT') throw err;
    }
    const clean = sanitizeLogField({ ts: new Date(now).toISOString(), ...entry });
    fs.appendFileSync(logPath, `${JSON.stringify(clean)}\n`, 'utf8');
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err?.code || err?.message || 'write_error' };
  }
}

export function* readLogEntries(logPath) {
  if (!logPath || !fs.existsSync(logPath)) return;
  if (!isSymlinkSafe(logPath)) return;
  const raw = normalizeNewlines(fs.readFileSync(logPath, 'utf8'));
  const lines = raw.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      yield { ok: true, entry: parseJsonSafe(trimmed) };
    } catch {
      yield { ok: false, raw: trimmed };
    }
  }
}

export function countRecentDenials(logPath, signature, windowMs, nowMs = Date.now()) {
  if (!signature) return 0;
  let count = 0;
  for (const item of readLogEntries(logPath)) {
    if (!item.ok) continue;
    const e = item.entry;
    if (e.event !== 'deny' || e.signature !== signature) continue;
    const ts = Date.parse(e.ts);
    if (Number.isFinite(ts) && nowMs - ts >= 0 && nowMs - ts <= windowMs) {
      count++;
    }
  }
  return count;
}
