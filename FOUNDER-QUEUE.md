# Founder Action Queue (Owner-Only Actions)

All items below require founder credentials, account access, or explicit publication approval. Nothing here has been executed automatically.

## 1. Security Contact (DONE)
- Updated `docs/SECURITY.md` with plus-addressed Gmail alias `cs.a7md.m+subagent-gate-security@gmail.com`.
- Optional: create a Gmail filter for `to:cs.a7md.m+subagent-gate-security@gmail.com` to auto-label `subagent-gate-security` and skip inbox clutter.

## 2. Production Ed25519 Signing Keypair (DONE - Move Private Key to Password Manager)
- Generated production Ed25519 keypair and pinned public key in `src/core/manifest.mjs`.
- Private key is temporarily saved offline in `_scratch/founder-keys/ed25519-private.pem` (ignored by `.gitignore`). Move it to your password manager and delete the local scratch copy when ready.

## 3. Create GitHub Repository and Push
- Create the public repo on GitHub (https://github.com/new), name: `subagent-gate`.
- Run locally:
```bash
git status
git add -A
git commit -m "feat: initial v0.1.0 release candidate (F00-F10 verified)"
git remote add origin https://github.com/<your-handle>/subagent-gate.git
git push -u origin main
```
- Wait for `.github/workflows/ci.yml` to go green across Linux, Windows, macOS, and ARM.

## 4. Configure Optional GitHub Secrets and Variables (Settings -> Secrets and variables -> Actions)
- To enable npm provenance publish (`.github/workflows/publish.yml`):
  - Secret: `NPM_TOKEN` (granular access token from https://www.npmjs.com/settings/~/tokens)
  - Variable: `ENABLE_PUBLISH = true`
- To enable weekly capability probe (`.github/workflows/probe.yml`):
  - Variable: `ENABLE_PROBE = true`
- To enable weekly release watch (`.github/workflows/release-watch.yml`):
  - Variable: `ENABLE_RELEASE_WATCH = true`

## 5. Publish v0.1.0 to npm (Optional, After CI Is Green)
- Either create a GitHub Release tagged `v0.1.0` (triggers `publish.yml` with `--provenance`), OR run locally after `npm login`:
```bash
npm publish --access public
```

## 6. Post-Launch Community Verification
- Run >= 30 paired tasks from `bench/tasks.json` and analyze with `node bench/stats.mjs --input results.json` before publishing any savings percentage.
- Update `docs/SUPPORT-TIERS.md` once GitHub Actions verifies macOS and ARM.
