# F04: Signed Update Manifest (User-Accepted)

## Goal
Allow users to fetch, verify (Ed25519), diff, and explicitly accept signed tier/capability updates while staying 100% offline at all other times.

## Behaviour
- `src/core/manifest.mjs` fetches a static JSON manifest from policy URL (HTTPS only, reject HTTP or HTTPS->HTTP redirects, size cap 256 KiB), verifies Ed25519 signature via Node `node:crypto` against pinned repo public key, validates against `schemas/manifest.schema.json`.
- Rejects bad signature, version downgrade (`manifest.version <= acceptedVersion`), expired `expiresAt`, oversized payload, or schema mismatch.
- `src/cmd/update.mjs` prints exact diff vs local policy and requires interactive confirmation to apply; stores `acceptedVersion`.
- `--auto` is permitted ONLY for additive changes (new tiers/caps), NEVER for loosening policy rules or altering thresholds.
- Bundled fallback always works offline; zero network calls outside `update`.

## Files touched
- Primary owner: `src/core/manifest.mjs`, `src/cmd/update.mjs`, `schemas/manifest.schema.json`, `test/unit/manifest.test.mjs`, `test/integration/update.test.mjs`.

## Shared modules reused
- Shared Library Check: checked shared catalog; zero external/private code copied.
- Reuses `src/core/platform.mjs`, `src/core/validate.mjs`, `src/core/caps.mjs` (semver compare), `test/lib/harness.mjs`.

## Inputs and outputs
- Manifest JSON: `{"version":"1.0.0","issuedAt":"...","expiresAt":"...","tiers":{...},"caps":{...},"signature":"<base64>"}`.
- CLI: `subagent-gate update [--url <https-url>] [--auto] [--yes] [--json]`.
- Output: diff summary + `applied:true|false` + exit 0 (or non-zero on rejection).

## Edge cases
- Tampered payload; wrong public key; downgrade attempt; expired manifest; HTTP URL or redirect to HTTP; response > 256 KiB; offline / DNS failure (graceful fallback); non-additive diff with `--auto` (rejected).

## Tests per layer L1..L6
- L1: `test/unit/manifest.test.mjs` with ephemeral test-generated Ed25519 keypair covering sign/verify, tamper, downgrade, expiry, additive vs loosening diff.
- L2: `test/integration/update.test.mjs` using local loopback server for valid, oversized, and redirect-to-http cases + offline fallback.
- L5: signature tamper, rollback, path traversal in manifest/state paths.

## Acceptance commands
- Precondition: requires F00, F03, and F05 merged.
- `node --test test/unit/manifest.test.mjs test/integration/update.test.mjs` -> exit 0, all security rejections verified.

## Out of scope
- Generating or storing production signing private keys in repo (founder custody in `FOUNDER-QUEUE.md`); background auto-updates.

## Depends on
- F00, F03, F05.

## Evidence to attach
- Unit + integration test output; proof that only `manifest.mjs` uses `fetch`/network APIs.
