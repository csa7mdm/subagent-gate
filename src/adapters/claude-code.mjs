import fs from 'node:fs';
import { parseJsonSafe } from '../core/validate.mjs';

export const MAX_STDIN_BYTES = 1024 * 1024;

export function readStdinCapped(maxBytes = MAX_STDIN_BYTES) {
  const chunks = [];
  let total = 0;
  const buf = Buffer.allocUnsafe(64 * 1024);
  while (true) {
    let n = 0;
    try {
      n = fs.readSync(0, buf, 0, buf.length, null);
    } catch (err) {
      if (err && err.code === 'EAGAIN') continue;
      throw err;
    }
    if (n === 0) break;
    total += n;
    if (total > maxBytes) {
      return { oversized: true, raw: '' };
    }
    chunks.push(Buffer.from(buf.subarray(0, n)));
  }
  return { oversized: false, raw: Buffer.concat(chunks).toString('utf8') };
}

export function parseHookInput(rawStdin) {
  if (typeof rawStdin !== 'string' || rawStdin.trim().length === 0) {
    return { ok: false, reason: 'empty_stdin' };
  }
  if (Buffer.byteLength(rawStdin, 'utf8') > MAX_STDIN_BYTES) {
    return { ok: false, reason: 'oversized_stdin' };
  }
  try {
    const payload = parseJsonSafe(rawStdin);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { ok: false, reason: 'non_object_json' };
    }
    return { ok: true, payload };
  } catch {
    return { ok: false, reason: 'malformed_json' };
  }
}

export function formatHookOutput(decision) {
  if (!decision || decision.allow) return '';
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: decision.reason,
    },
  });
}
