import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CLI_PATH = path.join(REPO_ROOT, 'bin', 'cli.mjs');

export function makeTempDir(prefix = 'subagent-gate-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  return {
    dir,
    cleanup() {
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

export function createFakeClock(startMs = Date.parse('2026-12-10T10:00:00.000Z')) {
  let current = startMs;
  return {
    now: () => current,
    advance(ms) {
      current += ms;
      return current;
    },
    set(ms) {
      current = ms;
    },
  };
}

export function buildAgentPayload(toolInput = {}, toolName = 'Agent') {
  return { tool_name: toolName, tool_input: toolInput };
}

export function buildFakeTranscript(records) {
  return `${records.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n')}\n`;
}

export function runCli(args, { stdin = '', env = {}, cwd = REPO_ROOT, timeout = 10000 } = {}) {
  const start = performance.now();
  const res = spawnSync(process.execPath, [CLI_PATH, ...args], {
    input: stdin,
    encoding: 'utf8',
    cwd,
    timeout,
    env: { ...process.env, ...env },
  });
  const elapsedMs = performance.now() - start;
  return {
    status: res.status,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
    error: res.error || null,
    elapsedMs,
  };
}

export function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}
