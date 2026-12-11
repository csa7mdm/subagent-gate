import fs from 'node:fs';
import path from 'node:path';
import {
  getArch,
  getClaudeSettingsPath,
  getDefaultCapsPath,
  getDefaultLogPath,
  getHomeDir,
  getPlatform,
} from './platform.mjs';
import { isSymlinkSafe, readJsonFile, writeJsonAtomic } from './validate.mjs';
import { loadRouting } from './routing.mjs';
import { EFFORT_MIN_VERSION, loadCapabilities, parseSemver, semverGte } from './caps.mjs';

const DEFAULT_REPO_ISSUES_URL = 'https://github.com/subagent-gate/subagent-gate/issues/new';

export function buildHookEntry(command = 'subagent-gate gate') {
  return {
    matcher: 'Agent',
    hooks: [
      {
        type: 'command',
        command,
      },
    ],
  };
}

function hasSubagentGateHook(settings) {
  const list = settings?.hooks?.PreToolUse;
  if (!Array.isArray(list)) return false;
  return list.some((entry) => {
    if (!entry || entry.matcher !== 'Agent' || !Array.isArray(entry.hooks)) return false;
    return entry.hooks.some((h) => typeof h?.command === 'string' && h.command.includes('subagent-gate'));
  });
}

function buildUnifiedDiff(beforeText, afterText, label = 'settings.json') {
  const beforeLines = beforeText ? beforeText.split('\n') : [];
  const afterLines = afterText ? afterText.split('\n') : [];
  const out = [`--- a/${label}`, `+++ b/${label}`];
  const maxLen = Math.max(beforeLines.length, afterLines.length);
  for (let i = 0; i < maxLen; i++) {
    const b = beforeLines[i];
    const a = afterLines[i];
    if (b === a) {
      if (b !== undefined) out.push(` ${b}`);
    } else {
      if (b !== undefined) out.push(`-${b}`);
      if (a !== undefined) out.push(`+${a}`);
    }
  }
  return out.join('\n');
}

export function buildInitPlan(settingsPath, opts = {}) {
  const target = settingsPath || getClaudeSettingsPath(opts.env);
  let beforeObj = {};
  let existed = false;

  if (fs.existsSync(target)) {
    existed = true;
    try {
      beforeObj = readJsonFile(target);
      if (!beforeObj || typeof beforeObj !== 'object' || Array.isArray(beforeObj)) {
        return { ok: false, error: 'settings_not_object', target };
      }
    } catch {
      return { ok: false, error: 'malformed_settings_json', target };
    }
  }

  const alreadyInstalled = hasSubagentGateHook(beforeObj);
  const afterObj = JSON.parse(JSON.stringify(beforeObj));
  if (!alreadyInstalled) {
    if (!afterObj.hooks || typeof afterObj.hooks !== 'object' || Array.isArray(afterObj.hooks)) {
      afterObj.hooks = {};
    }
    if (!Array.isArray(afterObj.hooks.PreToolUse)) {
      afterObj.hooks.PreToolUse = [];
    }
    afterObj.hooks.PreToolUse.push(buildHookEntry(opts.command || 'subagent-gate gate'));
  }

  const beforeText = existed ? JSON.stringify(beforeObj, null, 2) : '';
  const afterText = JSON.stringify(afterObj, null, 2);
  const diff = buildUnifiedDiff(beforeText, afterText, 'settings.json');

  return {
    ok: true,
    target,
    existed,
    alreadyInstalled,
    beforeObj,
    afterObj,
    diff,
  };
}

export function applyInitPlan(plan, opts = {}) {
  if (!plan || !plan.ok) {
    return { ok: false, error: plan?.error || 'invalid_plan' };
  }
  const nowMs = opts.now ? opts.now() : Date.now();
  let backupPath = null;
  if (plan.existed && fs.existsSync(plan.target)) {
    backupPath = `${plan.target}.bak.${nowMs}`;
    fs.copyFileSync(plan.target, backupPath);
  }
  writeJsonAtomic(plan.target, plan.afterObj);
  return { ok: true, backupPath };
}

export function sanitizeText(input, env = process.env) {
  let out = String(input ?? '');
  const home = getHomeDir(env);
  const needles = [
    home,
    home.replace(/\\/g, '/'),
    env?.USERPROFILE,
    env?.HOME,
    env?.USERNAME,
    env?.USER,
  ].filter((v) => typeof v === 'string' && v.length >= 2);

  for (const needle of needles) {
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(escaped, 'gi'), '<REDACTED>');
  }
  out = out.replace(/[A-Za-z]:\\[^\s"'`<>|]+/g, '<REDACTED>');
  out = out.replace(/\/(?:home|Users)\/[^\s"'`<>|]+/g, '<REDACTED>');
  return out;
}

function checkLogWritable(logPath) {
  if (!isSymlinkSafe(logPath)) {
    return { id: 'log_writable', status: 'fail', reason: 'log path is a symlink' };
  }
  let dir = path.dirname(path.resolve(logPath));
  while (!fs.existsSync(dir)) {
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  try {
    fs.accessSync(dir, fs.constants.W_OK);
    return { id: 'log_writable', status: 'pass', reason: 'state directory is writable' };
  } catch {
    return { id: 'log_writable', status: 'fail', reason: 'state directory is not writable' };
  }
}

export function runDoctorChecks(opts = {}) {
  const env = opts.env || process.env;
  const settingsPath = opts.settingsPath || getClaudeSettingsPath(env);
  const capsPath = opts.capsPath || getDefaultCapsPath(env);
  const logPath = opts.logPath || getDefaultLogPath(env);
  const nodeVersion = opts.nodeVersion || process.versions.node;

  const checks = [];

  // 1. Node >= 20
  if (semverGte(nodeVersion, '20.0.0')) {
    checks.push({ id: 'node_version', status: 'pass', reason: `Node ${nodeVersion} >= 20.0.0` });
  } else {
    checks.push({ id: 'node_version', status: 'fail', reason: `Node ${nodeVersion} < 20.0.0` });
  }

  // 2. Hook installed
  const initPlan = buildInitPlan(settingsPath, { env });
  if (!initPlan.ok) {
    checks.push({ id: 'hook_installed', status: 'fail', reason: `settings.json invalid (${initPlan.error})` });
  } else if (!initPlan.existed) {
    checks.push({ id: 'hook_installed', status: 'warn', reason: 'settings.json not found; run subagent-gate init' });
  } else if (initPlan.alreadyInstalled) {
    checks.push({ id: 'hook_installed', status: 'pass', reason: 'PreToolUse Agent hook is installed' });
  } else {
    checks.push({ id: 'hook_installed', status: 'warn', reason: 'PreToolUse Agent hook not found; run subagent-gate init' });
  }

  // 3. Policy age / staleness
  const routingRes = loadRouting({
    policyPath: opts.policyPath,
    cwd: opts.cwd,
    env,
    nowMs: opts.nowMs,
  });
  if (routingRes.warnings.length > 0) {
    checks.push({ id: 'policy_health', status: 'warn', reason: `policy warnings: ${routingRes.warnings[0]}` });
  } else if (routingRes.stale) {
    checks.push({ id: 'policy_health', status: 'warn', reason: `policy stale (${routingRes.staleReason})` });
  } else {
    checks.push({ id: 'policy_health', status: 'pass', reason: 'routing policy valid and fresh' });
  }

  // 4. Capabilities present
  const capsRes = loadCapabilities(capsPath);
  if (capsRes.corrupt) {
    checks.push({ id: 'caps_present', status: 'warn', reason: 'capabilities.json is corrupt (fail-soft active)' });
  } else if (capsRes.missing) {
    checks.push({ id: 'caps_present', status: 'warn', reason: 'capabilities.json missing; run subagent-gate probe' });
  } else {
    checks.push({ id: 'caps_present', status: 'pass', reason: 'capabilities.json loaded' });
  }

  // 5. Claude Code version
  const ccVer = capsRes.caps.ccVersion;
  if (!ccVer || !parseSemver(ccVer)) {
    checks.push({ id: 'cc_version', status: 'warn', reason: 'unknown Claude Code version (effort gating fail-soft)' });
  } else if (semverGte(ccVer, EFFORT_MIN_VERSION)) {
    checks.push({ id: 'cc_version', status: 'pass', reason: `Claude Code ${ccVer} >= ${EFFORT_MIN_VERSION}` });
  } else {
    checks.push({ id: 'cc_version', status: 'warn', reason: `Claude Code ${ccVer} < ${EFFORT_MIN_VERSION} (effort not enforced)` });
  }

  // 6. Effort key seen
  if (capsRes.caps.keysSeen.includes('effort')) {
    checks.push({ id: 'effort_key_seen', status: 'pass', reason: 'effort key observed in tool_input' });
  } else {
    checks.push({ id: 'effort_key_seen', status: 'warn', reason: 'effort key not yet observed by probe' });
  }

  // 7. Log writable
  checks.push(checkLogWritable(logPath));

  const ok = !checks.some((c) => c.status === 'fail');
  return {
    ok,
    checks,
    meta: {
      os: getPlatform(),
      arch: getArch(),
      node: `v${nodeVersion}`,
      ccVersion: ccVer,
      keysSeen: capsRes.caps.keysSeen,
    },
  };
}

export function formatSanitizedReport(result, opts = {}) {
  const env = opts.env || process.env;
  const checksLines = result.checks.map(
    (c) => `- [${c.status}] \`${c.id}\`: ${sanitizeText(c.reason, env)}`,
  );
  const ccVer = result.meta.ccVersion ? sanitizeText(result.meta.ccVersion, env) : 'unknown';
  const keys = result.meta.keysSeen.length > 0 ? result.meta.keysSeen.join(', ') : 'none';

  const body = [
    '### subagent-gate doctor report (sanitized)',
    `- OS: ${result.meta.os} (${result.meta.arch})`,
    `- Node: ${result.meta.node}`,
    `- Claude Code version: ${ccVer}`,
    `- Observed tool_input keys: ${keys}`,
    '',
    '#### Checks',
    ...checksLines,
  ].join('\n');

  const issueUrl = `${DEFAULT_REPO_ISSUES_URL}?template=bug.yml&title=${encodeURIComponent('doctor report')}&body=${encodeURIComponent(body)}`;
  return `${body}\n\nOptional issue link (not sent automatically):\n${issueUrl}`;
}
