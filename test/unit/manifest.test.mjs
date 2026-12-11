import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  signManifest,
  verifyManifest,
  diffManifest,
} from '../../src/core/manifest.mjs';

function makeKeyPair() {
  return crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

test('Ed25519 sign/verify succeeds and rejects tamper, wrong key, downgrade, and expiry', () => {
  const { publicKey, privateKey } = makeKeyPair();
  const other = makeKeyPair();
  const nowMs = Date.parse('2026-12-10T12:00:00.000Z');

  const unsigned = {
    version: '1.1.0',
    issuedAt: '2026-12-10T00:00:00.000Z',
    expiresAt: '2027-01-10T00:00:00.000Z',
    tiers: { cheap: 'haiku', mid: 'sonnet', top: 'opus', fast: 'haiku-fast' },
  };
  const signed = signManifest(unsigned, privateKey);

  // Valid
  assert.equal(verifyManifest(signed, { publicKeyPem: publicKey, acceptedVersion: '1.0.0', nowMs }).ok, true);

  // Tampered payload
  const tampered = { ...signed, tiers: { ...signed.tiers, cheap: 'opus' } };
  assert.equal(verifyManifest(tampered, { publicKeyPem: publicKey, nowMs }).reason, 'invalid_signature');

  // Wrong public key
  assert.equal(verifyManifest(signed, { publicKeyPem: other.publicKey, nowMs }).reason, 'invalid_signature');

  // Downgrade (equal and lower)
  assert.equal(verifyManifest(signed, { publicKeyPem: publicKey, acceptedVersion: '1.1.0', nowMs }).reason, 'version_downgrade');
  assert.equal(verifyManifest(signed, { publicKeyPem: publicKey, acceptedVersion: '1.2.0', nowMs }).reason, 'version_downgrade');

  // Expired
  const expiredMs = Date.parse('2027-02-01T00:00:00.000Z');
  assert.equal(verifyManifest(signed, { publicKeyPem: publicKey, nowMs: expiredMs }).reason, 'manifest_expired');

  // Schema mismatch
  assert.equal(verifyManifest({ version: '1.1.0' }, { publicKeyPem: publicKey, nowMs }).reason, 'invalid_schema');
});

test('diffManifest distinguishes additive-only changes from loosening/mutating changes', () => {
  const current = { tiers: { cheap: 'haiku', mid: 'sonnet', top: 'opus' } };

  const additive = diffManifest(current, {
    tiers: { cheap: 'haiku', mid: 'sonnet', top: 'opus', ultra: 'opus-next' },
  });
  assert.equal(additive.additiveOnly, true);
  assert.equal(additive.added.length, 1);
  assert.equal(additive.changed.length, 0);
  assert.equal(additive.removed.length, 0);

  const mutated = diffManifest(current, {
    tiers: { cheap: 'opus', mid: 'sonnet', top: 'opus' },
  });
  assert.equal(mutated.additiveOnly, false);
  assert.equal(mutated.changed.length, 1);

  const removed = diffManifest(current, {
    tiers: { cheap: 'haiku', mid: 'sonnet' },
  });
  assert.equal(removed.additiveOnly, false);
  assert.equal(removed.removed.length, 1);
});
