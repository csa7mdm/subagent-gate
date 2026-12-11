import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function getPlatform() {
  return process.platform;
}

export function getArch() {
  return process.arch;
}

export function getHomeDir(env = process.env) {
  if (env.SUBAGENT_GATE_HOME) return path.resolve(env.SUBAGENT_GATE_HOME);
  if (env.HOME && process.platform !== 'win32') return path.resolve(env.HOME);
  if (env.USERPROFILE && process.platform === 'win32') return path.resolve(env.USERPROFILE);
  return os.homedir();
}

export function getConfigDir(env = process.env) {
  if (env.SUBAGENT_GATE_CONFIG_DIR) return path.resolve(env.SUBAGENT_GATE_CONFIG_DIR);
  if (process.platform === 'win32') {
    const base = env.APPDATA || path.join(getHomeDir(env), 'AppData', 'Roaming');
    return path.join(base, 'subagent-gate');
  }
  const base = env.XDG_CONFIG_HOME || path.join(getHomeDir(env), '.config');
  return path.join(base, 'subagent-gate');
}

export function getStateDir(env = process.env) {
  if (env.SUBAGENT_GATE_STATE_DIR) return path.resolve(env.SUBAGENT_GATE_STATE_DIR);
  if (process.platform === 'win32') {
    const base = env.LOCALAPPDATA || path.join(getHomeDir(env), 'AppData', 'Local');
    return path.join(base, 'subagent-gate');
  }
  const base = env.XDG_STATE_HOME || path.join(getHomeDir(env), '.local', 'state');
  return path.join(base, 'subagent-gate');
}

export function getDefaultPolicyPath(env = process.env) {
  return path.join(getConfigDir(env), 'routing.json');
}

export function getDefaultCapsPath(env = process.env) {
  return path.join(getStateDir(env), 'capabilities.json');
}

export function getDefaultLogPath(env = process.env) {
  return path.join(getStateDir(env), 'decisions.jsonl');
}

export function getClaudeProjectsDir(env = process.env) {
  return path.join(getHomeDir(env), '.claude', 'projects');
}

export function getClaudeSettingsPath(env = process.env) {
  return path.join(getHomeDir(env), '.claude', 'settings.json');
}

export function getRepoRoot(importMetaUrl) {
  const here = path.dirname(fileURLToPath(importMetaUrl));
  return path.resolve(here, '..', '..');
}

export function resolveFromModule(importMetaUrl, ...segments) {
  const here = path.dirname(fileURLToPath(importMetaUrl));
  return path.resolve(here, ...segments);
}

export function normalizeNewlines(text) {
  return String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function isSubPath(parentDir, candidatePath) {
  const rel = path.relative(path.resolve(parentDir), path.resolve(candidatePath));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function toLongPath(filePath) {
  const resolved = path.resolve(filePath);
  if (process.platform === 'win32' && resolved.length >= 240 && !resolved.startsWith('\\\\?\\')) {
    if (resolved.startsWith('\\\\')) {
      return `\\\\?\\UNC\\${resolved.slice(2)}`;
    }
    return `\\\\?\\${resolved}`;
  }
  return resolved;
}

export function isTty(stream = process.stdin) {
  return Boolean(stream && stream.isTTY);
}
