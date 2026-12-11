import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getDefaultPolicyPath, getStateDir, resolveFromModule } from './platform.mjs';
import { isSymlinkSafe, parseJsonSafe, readJsonFile, validateSchema, writeJsonAtomic } from './validate.mjs';
import { compareSemver, parseSemver } from './caps.mjs';

export const MAX_MANIFEST_BYTES = 256 * 1024;
const MAX_REDIRECTS = 3;

// Production Ed25519 public key (matching private key is kept offline by the maintainer).
export const PINNED_PUBLIC_KEY_PEM = [
  '-----BEGIN PUBLIC KEY-----',
  'MCowBQYDK2VwAyEACDGkybccYGc1xnLYeAwJ7Wq0+HO79QZvnfFhTvGqHLo=',
  '-----END PUBLIC KEY-----',
].join('\n');

let cachedSchema = null;

export function getManifestSchema() {
  if (!cachedSchema) {
    const schemaPath = resolveFromModule(import.meta.url, '..', '..', 'schemas', 'manifest.schema.json');
    cachedSchema = readJsonFile(schemaPath);
  }
  return cachedSchema;
}

function stableStringify(val) {
  if (Array.isArray(val)) {
    return `[${val.map(stableStringify).join(',')}]`;
  }
  if (val && typeof val === 'object') {
    const keys = Object.keys(val).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(val[k])}`).join(',')}}`;
  }
  return JSON.stringify(val);
}

export function canonicalManifestPayload(manifest) {
  const copy = {};
  for (const [k, v] of Object.entries(manifest || {})) {
    if (k === 'signature') continue;
    copy[k] = v;
  }
  return stableStringify(copy);
}

export function signManifest(unsignedManifest, privateKeyPem) {
  const payload = Buffer.from(canonicalManifestPayload(unsignedManifest), 'utf8');
  const sig = crypto.sign(null, payload, privateKeyPem).toString('base64');
  return { ...unsignedManifest, signature: sig };
}

export function verifyManifest(manifest, opts = {}) {
  const errs = validateSchema(manifest, getManifestSchema());
  if (errs.length > 0) {
    return { ok: false, reason: 'invalid_schema', detail: errs[0] };
  }

  if (!parseSemver(manifest.version)) {
    return { ok: false, reason: 'invalid_version', detail: manifest.version };
  }

  const issuedMs = Date.parse(manifest.issuedAt);
  const expiresMs = Date.parse(manifest.expiresAt);
  const nowMs = opts.nowMs ?? Date.now();
  if (!Number.isFinite(issuedMs) || !Number.isFinite(expiresMs)) {
    return { ok: false, reason: 'invalid_timestamps' };
  }
  if (expiresMs <= nowMs) {
    return { ok: false, reason: 'manifest_expired' };
  }

  if (opts.acceptedVersion) {
    const cmp = compareSemver(manifest.version, opts.acceptedVersion);
    if (cmp === null || cmp <= 0) {
      return { ok: false, reason: 'version_downgrade', detail: `${manifest.version} <= ${opts.acceptedVersion}` };
    }
  }

  const pubKey = opts.publicKeyPem || PINNED_PUBLIC_KEY_PEM;
  try {
    const payload = Buffer.from(canonicalManifestPayload(manifest), 'utf8');
    const sigBuf = Buffer.from(manifest.signature, 'base64');
    const valid = crypto.verify(null, payload, pubKey, sigBuf);
    if (!valid) {
      return { ok: false, reason: 'invalid_signature' };
    }
  } catch {
    return { ok: false, reason: 'invalid_signature' };
  }

  return { ok: true, reason: 'verified' };
}

function isLoopbackHost(hostname) {
  return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1';
}

function validateUrlProtocol(urlObj, allowLocalHttp) {
  if (urlObj.protocol === 'https:') return { ok: true };
  if (allowLocalHttp && urlObj.protocol === 'http:' && isLoopbackHost(urlObj.hostname)) {
    return { ok: true };
  }
  return { ok: false, reason: 'insecure_http_url' };
}

async function readBodyCapped(response, maxBytes = MAX_MANIFEST_BYTES) {
  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      return { ok: false, reason: 'manifest_oversized' };
    }
    return { ok: true, text };
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return { ok: false, reason: 'manifest_oversized' };
    }
    chunks.push(Buffer.from(value));
  }
  return { ok: true, text: Buffer.concat(chunks).toString('utf8') };
}

export async function fetchManifest(rawUrl, opts = {}) {
  const allowLocalHttp = Boolean(opts.allowLocalHttp);
  const fetchFn = opts.fetch || globalThis.fetch;
  const maxBytes = opts.maxBytes ?? MAX_MANIFEST_BYTES;

  let currentUrl;
  try {
    currentUrl = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'invalid_url', offlineFallback: true };
  }

  const initialProto = validateUrlProtocol(currentUrl, allowLocalHttp);
  if (!initialProto.ok) {
    return { ok: false, reason: initialProto.reason, offlineFallback: true };
  }

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res;
    try {
      res = await fetchFn(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(opts.timeoutMs ?? 10000),
      });
    } catch (err) {
      return { ok: false, reason: 'network_error', detail: err?.message || 'fetch_failed', offlineFallback: true };
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers?.get?.('location');
      if (!loc || hop === MAX_REDIRECTS) {
        return { ok: false, reason: 'too_many_redirects', offlineFallback: true };
      }
      let nextUrl;
      try {
        nextUrl = new URL(loc, currentUrl);
      } catch {
        return { ok: false, reason: 'invalid_redirect_url', offlineFallback: true };
      }
      if (nextUrl.protocol !== 'https:') {
        return { ok: false, reason: 'redirect_to_http', offlineFallback: true };
      }
      currentUrl = nextUrl;
      continue;
    }

    if (!res.ok) {
      return { ok: false, reason: `http_${res.status}`, offlineFallback: true };
    }

    const body = await readBodyCapped(res, maxBytes);
    if (!body.ok) {
      return { ok: false, reason: body.reason, offlineFallback: true };
    }

    try {
      const manifest = parseJsonSafe(body.text);
      return { ok: true, manifest };
    } catch {
      return { ok: false, reason: 'malformed_manifest_json', offlineFallback: true };
    }
  }

  return { ok: false, reason: 'too_many_redirects', offlineFallback: true };
}

export function diffManifest(currentPolicy, manifest) {
  const curTiers = currentPolicy?.tiers || {};
  const nextTiers = manifest?.tiers || {};
  const added = [];
  const changed = [];
  const removed = [];

  for (const [k, v] of Object.entries(nextTiers)) {
    if (!Object.prototype.hasOwnProperty.call(curTiers, k)) {
      added.push({ key: k, value: v });
    } else if (curTiers[k] !== v) {
      changed.push({ key: k, from: curTiers[k], to: v });
    }
  }
  for (const k of Object.keys(curTiers)) {
    if (!Object.prototype.hasOwnProperty.call(nextTiers, k)) {
      removed.push({ key: k, from: curTiers[k] });
    }
  }

  const additiveOnly = changed.length === 0 && removed.length === 0;
  return { added, changed, removed, additiveOnly };
}

export function getManifestStatePath(env = process.env) {
  return path.join(getStateDir(env), 'manifest-state.json');
}

export function loadAcceptedState(statePath = getManifestStatePath()) {
  if (!statePath || !isSymlinkSafe(statePath) || !fs.existsSync(statePath)) {
    return { acceptedVersion: null, acceptedAt: null };
  }
  try {
    const data = readJsonFile(statePath);
    return {
      acceptedVersion: typeof data.acceptedVersion === 'string' ? data.acceptedVersion : null,
      acceptedAt: typeof data.acceptedAt === 'string' ? data.acceptedAt : null,
    };
  } catch {
    return { acceptedVersion: null, acceptedAt: null };
  }
}

export function applyManifestUpdate(manifest, opts = {}) {
  const policyPath = opts.policyPath || getDefaultPolicyPath(opts.env);
  const statePath = opts.statePath || getManifestStatePath(opts.env);
  const nowMs = opts.nowMs ?? Date.now();

  if (!isSymlinkSafe(policyPath) || !isSymlinkSafe(statePath)) {
    return { ok: false, reason: 'symlink_refused' };
  }

  let current = opts.basePolicy ? { ...opts.basePolicy } : {};
  if (fs.existsSync(policyPath)) {
    try {
      current = readJsonFile(policyPath);
    } catch {
      return { ok: false, reason: 'unreadable_local_policy' };
    }
  }

  const updated = {
    ...current,
    tiers: { ...(current.tiers || {}), ...(manifest.tiers || {}) },
    verifiedAt: new Date(nowMs).toISOString().slice(0, 10),
  };

  writeJsonAtomic(policyPath, updated);
  writeJsonAtomic(statePath, {
    acceptedVersion: manifest.version,
    acceptedAt: new Date(nowMs).toISOString(),
  });
  return { ok: true, policyPath, statePath };
}
