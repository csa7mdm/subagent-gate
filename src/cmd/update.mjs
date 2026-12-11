import fs from 'node:fs';
import {
  applyManifestUpdate,
  diffManifest,
  fetchManifest,
  getManifestStatePath,
  loadAcceptedState,
  verifyManifest,
} from '../core/manifest.mjs';
import { loadRouting } from '../core/routing.mjs';
import { getDefaultPolicyPath } from '../core/platform.mjs';
import { readJsonFile } from '../core/validate.mjs';

function emit(flags, obj, text) {
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(obj)}\n`);
  } else {
    process.stdout.write(`${text}\n`);
  }
}

export async function run(parsed, deps = {}) {
  const flags = parsed?.flags || {};
  const policyPath = flags.policy || deps.policyPath || getDefaultPolicyPath();
  const statePath = flags.state || deps.statePath || getManifestStatePath();
  const nowMs = deps.now ? deps.now() : Date.now();

  const routing = loadRouting({ policyPath: fs.existsSync(policyPath) ? policyPath : undefined, nowMs });
  const url = flags.url || routing.policy.manifestUrl;
  const pubKeyPem = flags.pubkey
    ? fs.readFileSync(flags.pubkey, 'utf8')
    : deps.publicKeyPem;

  let manifest;
  if (flags.file) {
    try {
      manifest = readJsonFile(flags.file);
    } catch {
      emit(flags, { ok: false, applied: false, reason: 'unreadable_manifest_file' }, 'update failed: unreadable manifest file');
      return 1;
    }
  } else {
    if (!url) {
      emit(flags, { ok: false, applied: false, reason: 'no_manifest_url' }, 'update skipped: no manifest URL configured');
      return 1;
    }
    const fetched = await fetchManifest(url, {
      allowLocalHttp: Boolean(deps.allowLocalHttp || process.env.SUBAGENT_GATE_ALLOW_LOCAL_HTTP === '1'),
      fetch: deps.fetch,
    });
    if (!fetched.ok) {
      emit(
        flags,
        { ok: false, applied: false, reason: fetched.reason, offlineFallback: true },
        `update failed (${fetched.reason}); keeping local bundled policy offline`,
      );
      return 1;
    }
    manifest = fetched.manifest;
  }

  const state = loadAcceptedState(statePath);
  const ver = verifyManifest(manifest, {
    publicKeyPem: pubKeyPem,
    acceptedVersion: state.acceptedVersion,
    nowMs,
  });
  if (!ver.ok) {
    emit(flags, { ok: false, applied: false, reason: ver.reason }, `update rejected: ${ver.reason}`);
    return 1;
  }

  const diff = diffManifest(routing.policy, manifest);

  if (flags.auto && !diff.additiveOnly) {
    emit(
      flags,
      { ok: false, applied: false, reason: 'non_additive_auto_rejected', diff },
      'update rejected: --auto permits additive changes only',
    );
    return 1;
  }

  const shouldApply = Boolean(flags.yes || (flags.auto && diff.additiveOnly));
  if (!shouldApply) {
    emit(
      flags,
      { ok: true, applied: false, version: manifest.version, diff },
      `manifest v${manifest.version} verified (added=${diff.added.length}, changed=${diff.changed.length}, removed=${diff.removed.length}). Re-run with --yes to apply.`,
    );
    return 0;
  }

  const applied = applyManifestUpdate(manifest, {
    policyPath,
    statePath,
    basePolicy: routing.policy,
    nowMs,
  });
  if (!applied.ok) {
    emit(flags, { ok: false, applied: false, reason: applied.reason }, `update failed: ${applied.reason}`);
    return 1;
  }

  emit(
    flags,
    { ok: true, applied: true, version: manifest.version, diff },
    `applied manifest v${manifest.version} (added=${diff.added.length}, changed=${diff.changed.length}, removed=${diff.removed.length})`,
  );
  return 0;
}
