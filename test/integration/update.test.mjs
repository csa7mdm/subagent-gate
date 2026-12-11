import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { makeTempDir, CLI_PATH, REPO_ROOT } from '../lib/harness.mjs';
import { signManifest, MAX_MANIFEST_BYTES } from '../../src/core/manifest.mjs';

function runCliAsync(args, { env = {} } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI_PATH, ...args], {
      cwd: REPO_ROOT,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c) => { stdout += c; });
    child.stderr.on('data', (c) => { stderr += c; });
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

function makeKeyPair() {
  return crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

function startServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('update CLI handles valid signed manifest, --auto additive vs non-additive, oversized, redirect-to-http, and offline fallback', async () => {
  const { publicKey, privateKey } = makeKeyPair();
  const tmp = makeTempDir();
  const pubPath = path.join(tmp.dir, 'pub.pem');
  fs.writeFileSync(pubPath, publicKey, 'utf8');

  const additiveManifest = signManifest({
    version: '1.1.0',
    issuedAt: '2026-12-10T00:00:00.000Z',
    expiresAt: '2028-01-01T00:00:00.000Z',
    tiers: { cheap: 'haiku', mid: 'sonnet', top: 'opus', fast: 'haiku-fast' },
  }, privateKey);

  const mutatingManifest = signManifest({
    version: '1.2.0',
    issuedAt: '2026-12-10T00:00:00.000Z',
    expiresAt: '2028-01-01T00:00:00.000Z',
    tiers: { cheap: 'opus', mid: 'sonnet', top: 'opus' },
  }, privateKey);

  const { server, url } = await startServer((req, res) => {
    if (req.url === '/additive.json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(additiveManifest));
    } else if (req.url === '/mutating.json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(mutatingManifest));
    } else if (req.url === '/oversized.json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"pad":"' + 'x'.repeat(MAX_MANIFEST_BYTES + 1024) + '"}');
    } else if (req.url === '/redirect-http') {
      res.writeHead(302, { location: 'http://example.com/manifest.json' });
      res.end();
    } else {
      res.writeHead(404);
      res.end();
    }
  });

  try {
    const baseEnv = {
      SUBAGENT_GATE_STATE_DIR: tmp.dir,
      SUBAGENT_GATE_CONFIG_DIR: tmp.dir,
    };

    // 1. Insecure HTTP rejected by default
    const resHttp = await runCliAsync(['update', '--url', `${url}/additive.json`, '--pubkey', pubPath, '--json'], { env: baseEnv });
    assert.equal(resHttp.status, 1);
    assert.equal(JSON.parse(resHttp.stdout).reason, 'insecure_http_url');

    const localEnv = { ...baseEnv, SUBAGENT_GATE_ALLOW_LOCAL_HTTP: '1' };

    // 2. Preview without --yes -> applied:false, exit 0
    const resPreview = await runCliAsync(['update', '--url', `${url}/additive.json`, '--pubkey', pubPath, '--json'], { env: localEnv });
    assert.equal(resPreview.status, 0, resPreview.stderr);
    const prevOut = JSON.parse(resPreview.stdout);
    assert.equal(prevOut.ok, true);
    assert.equal(prevOut.applied, false);

    // 3. --auto on additive manifest -> applied:true, exit 0
    const resAutoOk = await runCliAsync(['update', '--url', `${url}/additive.json`, '--pubkey', pubPath, '--auto', '--json'], { env: localEnv });
    assert.equal(resAutoOk.status, 0, resAutoOk.stderr);
    assert.equal(JSON.parse(resAutoOk.stdout).applied, true);

    // 4. Replay same version -> downgrade rejected
    const resReplay = await runCliAsync(['update', '--url', `${url}/additive.json`, '--pubkey', pubPath, '--yes', '--json'], { env: localEnv });
    assert.equal(resReplay.status, 1);
    assert.equal(JSON.parse(resReplay.stdout).reason, 'version_downgrade');

    // 5. --auto on non-additive manifest -> rejected
    const resAutoBad = await runCliAsync(['update', '--url', `${url}/mutating.json`, '--pubkey', pubPath, '--auto', '--json'], { env: localEnv });
    assert.equal(resAutoBad.status, 1);
    assert.equal(JSON.parse(resAutoBad.stdout).reason, 'non_additive_auto_rejected');

    // 6. Oversized > 256 KiB -> rejected
    const resBig = await runCliAsync(['update', '--url', `${url}/oversized.json`, '--pubkey', pubPath, '--json'], { env: localEnv });
    assert.equal(resBig.status, 1);
    assert.equal(JSON.parse(resBig.stdout).reason, 'manifest_oversized');

    // 7. Redirect to HTTP -> rejected
    const resRedir = await runCliAsync(['update', '--url', `${url}/redirect-http`, '--pubkey', pubPath, '--json'], { env: localEnv });
    assert.equal(resRedir.status, 1);
    assert.equal(JSON.parse(resRedir.stdout).reason, 'redirect_to_http');

    // 8. Offline / closed port -> graceful fallback
    const resOffline = await runCliAsync(['update', '--url', 'http://127.0.0.1:1/manifest.json', '--pubkey', pubPath, '--json'], { env: localEnv });
    assert.equal(resOffline.status, 1);
    const offOut = JSON.parse(resOffline.stdout);
    assert.equal(offOut.reason, 'network_error');
    assert.equal(offOut.offlineFallback, true);
  } finally {
    server.close();
    tmp.cleanup();
  }
});

test('security: only src/core/manifest.mjs references network fetch APIs', () => {
  const hits = [];
  function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile() && e.name.endsWith('.mjs')) {
        const src = fs.readFileSync(full, 'utf8');
        if (/\b(?:globalThis\.fetch|fetch\s*\(|node:http|node:https|node:net)\b/.test(src)) {
          hits.push(path.relative(REPO_ROOT, full).replace(/\\/g, '/'));
        }
      }
    }
  }
  walk(path.join(REPO_ROOT, 'src'));
  walk(path.join(REPO_ROOT, 'bin'));
  assert.deepEqual(hits, ['src/core/manifest.mjs']);
});
