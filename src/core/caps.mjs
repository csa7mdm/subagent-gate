import fs from 'node:fs';
import { getDefaultCapsPath, getPlatform, resolveFromModule } from './platform.mjs';
import { readJsonFile, writeJsonAtomic, validateSchema } from './validate.mjs';

export const EFFORT_MIN_VERSION = '2.1.292';

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

let cachedSchema = null;

export function getCapsSchema() {
  if (!cachedSchema) {
    const schemaPath = resolveFromModule(import.meta.url, '..', '..', 'schemas', 'caps.schema.json');
    cachedSchema = readJsonFile(schemaPath);
  }
  return cachedSchema;
}

export function validateCaps(data) {
  return validateSchema(data, getCapsSchema());
}

export function parseSemver(version) {
  if (typeof version !== 'string') return null;
  const trimmed = version.trim();
  const m = SEMVER_RE.exec(trimmed);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
  };
}

export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return null;
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;
  return 0;
}

export function semverGte(version, minVersion = EFFORT_MIN_VERSION) {
  const cmp = compareSemver(version, minVersion);
  return cmp !== null && cmp >= 0;
}

export function isEffortEnforced(caps) {
  if (!caps || typeof caps !== 'object') return false;
  if (Array.isArray(caps.keysSeen) && caps.keysSeen.includes('effort')) {
    return true;
  }
  if (typeof caps.ccVersion === 'string' && semverGte(caps.ccVersion, EFFORT_MIN_VERSION)) {
    return true;
  }
  return false;
}

export function extractToolInputKeys(payload) {
  const toolInput = payload?.tool_input;
  if (!toolInput || typeof toolInput !== 'object' || Array.isArray(toolInput)) {
    return [];
  }
  const keys = Object.keys(toolInput).filter((k) => typeof k === 'string' && k.length > 0);
  return [...new Set(keys)].sort();
}

export function createEmptyCaps() {
  return {
    ccVersion: null,
    os: getPlatform(),
    keysSeen: [],
    effortSupported: false,
    firstSeen: null,
  };
}

export function loadCapabilities(capsPath = getDefaultCapsPath()) {
  if (!capsPath || !fs.existsSync(capsPath)) {
    return { ok: true, missing: true, corrupt: false, error: null, caps: createEmptyCaps() };
  }
  try {
    const data = readJsonFile(capsPath);
    const errs = validateCaps(data);
    if (errs.length > 0) {
      return { ok: false, missing: false, corrupt: true, error: errs[0], caps: createEmptyCaps() };
    }
    const normalized = {
      ccVersion: data.ccVersion,
      os: data.os,
      keysSeen: [...new Set(data.keysSeen)].sort(),
      effortSupported: isEffortEnforced(data),
      firstSeen: data.firstSeen,
    };
    return { ok: true, missing: false, corrupt: false, error: null, caps: normalized };
  } catch (err) {
    return {
      ok: false,
      missing: false,
      corrupt: true,
      error: err?.message || 'parse_failed',
      caps: createEmptyCaps(),
    };
  }
}

export function saveCapabilities(capsPath, caps) {
  const target = capsPath || getDefaultCapsPath();
  writeJsonAtomic(target, caps);
  return target;
}

export function recordProbeObservation(payload, opts = {}) {
  const capsPath = opts.capsPath || getDefaultCapsPath();
  const nowMs = opts.now ? opts.now() : Date.now();
  const existing = loadCapabilities(capsPath);
  const prev = existing.ok && !existing.missing ? existing.caps : createEmptyCaps();

  const observedKeys = extractToolInputKeys(payload);
  const keysSeen = [...new Set([...prev.keysSeen, ...observedKeys])].sort();

  const rawVersion = opts.ccVersion ?? payload?.cc_version ?? payload?.claude_code_version ?? prev.ccVersion ?? null;
  const ccVersion = typeof rawVersion === 'string' && rawVersion.trim().length > 0
    ? rawVersion.trim()
    : null;

  const next = {
    ccVersion,
    os: getPlatform(),
    keysSeen,
    effortSupported: isEffortEnforced({ ccVersion, keysSeen }),
    firstSeen: prev.firstSeen || new Date(nowMs).toISOString(),
  };

  if (opts.persist !== false) {
    saveCapabilities(capsPath, next);
  }
  return next;
}
