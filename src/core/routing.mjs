import fs from 'node:fs';
import path from 'node:path';
import { getDefaultPolicyPath, resolveFromModule } from './platform.mjs';
import { readJsonFile, validateSchema, sanitizeObject } from './validate.mjs';

const VALID_PRESETS = new Set(['cheap', 'balanced', 'quality']);
const DAY_MS = 86_400_000;

let cachedSchema = null;

export function getRoutingSchema() {
  if (!cachedSchema) {
    const schemaPath = resolveFromModule(import.meta.url, '..', '..', 'schemas', 'routing.schema.json');
    cachedSchema = readJsonFile(schemaPath);
  }
  return cachedSchema;
}

export function loadPreset(name = 'balanced') {
  const safeName = VALID_PRESETS.has(name) ? name : 'balanced';
  const presetPath = resolveFromModule(import.meta.url, '..', '..', 'presets', `${safeName}.json`);
  return readJsonFile(presetPath);
}

export function validateRoutingPolicy(policy) {
  return validateSchema(policy, getRoutingSchema());
}

function unionAllowList(a = [], b = []) {
  const seen = new Set();
  const out = [];
  for (const item of [...a, ...b]) {
    const key = typeof item === 'string' ? `s:${item}` : `o:${JSON.stringify(item)}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

export function mergePolicy(base, override) {
  if (!override || typeof override !== 'object') return sanitizeObject(base);
  const cleanBase = sanitizeObject(base);
  const cleanOver = sanitizeObject(override);
  const merged = { ...cleanBase, ...cleanOver };

  if (cleanBase.tiers || cleanOver.tiers) {
    merged.tiers = { ...(cleanBase.tiers || {}), ...(cleanOver.tiers || {}) };
  }
  if (cleanBase.classes || cleanOver.classes) {
    merged.classes = { ...(cleanBase.classes || {}) };
    for (const [k, v] of Object.entries(cleanOver.classes || {})) {
      merged.classes[k] = { ...(merged.classes[k] || {}), ...v };
    }
  }
  merged.allowList = unionAllowList(cleanBase.allowList || [], cleanOver.allowList || []);
  return merged;
}

export function checkStaleness(policy, { nowMs = Date.now(), manifestNewer = false } = {}) {
  const verifiedMs = Date.parse(policy?.verifiedAt || '');
  const maxAgeDays = typeof policy?.maxAgeDays === 'number' ? policy.maxAgeDays : 14;
  if (!Number.isFinite(verifiedMs)) {
    return { stale: true, staleReason: 'invalid_verifiedAt' };
  }
  const ageDays = (nowMs - verifiedMs) / DAY_MS;
  if (ageDays > maxAgeDays) {
    return { stale: true, staleReason: `policy_age_${Math.floor(ageDays)}d_gt_${maxAgeDays}d` };
  }
  if (manifestNewer) {
    return { stale: true, staleReason: 'newer_manifest_available' };
  }
  return { stale: false, staleReason: null };
}

export function loadRouting(opts = {}) {
  const presetName = opts.preset || 'balanced';
  let policy = loadPreset(presetName);
  const sources = [`preset:${presetName}`];
  const warnings = [];

  const candidates = [];
  if (opts.policyPath) {
    candidates.push({ label: 'explicit', file: path.resolve(opts.policyPath) });
  } else {
    candidates.push({ label: 'user', file: getDefaultPolicyPath(opts.env) });
  }
  if (opts.cwd) {
    candidates.push({ label: 'repo', file: path.join(path.resolve(opts.cwd), '.subagent-gate.json') });
  }

  for (const cand of candidates) {
    if (!fs.existsSync(cand.file)) continue;
    try {
      const over = readJsonFile(cand.file);
      const next = mergePolicy(policy, over);
      const errs = validateRoutingPolicy(next);
      if (errs.length > 0) {
        warnings.push(`${cand.label}_invalid_schema:${errs[0]}`);
        continue;
      }
      policy = next;
      sources.push(cand.label);
    } catch (err) {
      warnings.push(`${cand.label}_read_error:${err?.message || 'parse_failed'}`);
    }
  }

  const { stale, staleReason } = checkStaleness(policy, {
    nowMs: opts.nowMs,
    manifestNewer: Boolean(opts.manifestNewer),
  });

  return { policy, sources, warnings, stale, staleReason };
}
