import crypto from 'node:crypto';

export const DEFAULT_POLICY = {
  version: 1,
  verifiedAt: '2026-12-10',
  maxAgeDays: 14,
  tiers: { cheap: 'haiku', mid: 'sonnet', top: 'opus' },
  classes: {
    'read-only': { tier: 'cheap', effort: 'low', agentType: 'mapper', alt: 'Explore' },
    work: { tier: 'mid', effort: 'medium', agentType: 'general-purpose' },
    design: { tier: 'top', effort: 'high', agentType: 'Plan' },
  },
  readOnlyKeywords: [
    'search', 'find', 'grep', 'read', 'list', 'triage',
    'summarize', 'summarise', 'scan', 'locate', 'map', 'inventory',
  ],
  writeKeywords: [
    'fix', 'edit', 'implement', 'write', 'build', 'create',
    'refactor', 'patch', 'change', 'update', 'commit', 'test', 'delete',
  ],
  allowList: [],
};

function normalizeText(value) {
  return String(value || '')
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .toLowerCase();
}

function matchKeywords(text, keywords) {
  if (!Array.isArray(keywords) || !text) return [];
  const hits = [];
  for (const kw of keywords) {
    if (typeof kw !== 'string' || !kw) continue;
    const needle = kw.toLowerCase();
    if (text.includes(needle)) hits.push(kw);
  }
  return hits;
}

export function buildSpawnSignature(toolName, toolInput) {
  const type = normalizeText(toolInput?.subagent_type || 'none');
  const model = normalizeText(toolInput?.model || 'none');
  const effort = normalizeText(toolInput?.effort || 'none');
  const promptPrefix = normalizeText(toolInput?.prompt || toolInput?.description || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
  const raw = `${normalizeText(toolName)}|${type}|${model}|${effort}|${promptPrefix}`;
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
}

function isAllowListed(toolInput, allowList) {
  if (!Array.isArray(allowList) || allowList.length === 0) return false;
  const subType = normalizeText(toolInput?.subagent_type || '');
  const desc = normalizeText(toolInput?.description || '');
  for (const entry of allowList) {
    if (typeof entry === 'string') {
      const norm = normalizeText(entry);
      if (norm && (subType === norm || desc.startsWith(norm))) return true;
    } else if (entry && typeof entry === 'object') {
      if (entry.subagent_type && normalizeText(entry.subagent_type) === subType) return true;
      if (entry.descriptionPrefix && desc.startsWith(normalizeText(entry.descriptionPrefix))) return true;
    }
  }
  return false;
}

export function decide(payload, routing = DEFAULT_POLICY, caps = { effortSupported: true }, opts = {}) {
  if (!payload || typeof payload !== 'object') {
    return { allow: true, failOpen: true, reason: 'invalid_payload' };
  }
  if (payload.tool_name && payload.tool_name !== 'Agent') {
    return { allow: true, reason: 'non_agent_tool' };
  }
  if (!payload.tool_input || typeof payload.tool_input !== 'object' || Array.isArray(payload.tool_input)) {
    return { allow: true, failOpen: true, reason: 'missing_tool_input' };
  }

  const policy = routing || DEFAULT_POLICY;
  const t = payload.tool_input;
  const text = normalizeText(`${t.description || ''} ${t.prompt || ''}`);
  const matchedWrite = matchKeywords(text, policy.writeKeywords);
  const matchedRead = matchKeywords(text, policy.readOnlyKeywords);
  const isReadOnly = matchedWrite.length === 0 && matchedRead.length > 0;
  const taskClass = isReadOnly ? 'read-only' : 'work';
  const cls = (policy.classes && policy.classes[taskClass]) || DEFAULT_POLICY.classes[taskClass];
  const tiers = policy.tiers || DEFAULT_POLICY.tiers;
  const suggestedModel = tiers[cls.tier] || DEFAULT_POLICY.tiers[cls.tier] || 'haiku';
  const suggestion = {
    model: suggestedModel,
    effort: cls.effort,
    subagent_type: cls.agentType,
  };
  const signature = buildSpawnSignature(payload.tool_name || 'Agent', t);
  const explain = {
    class: taskClass,
    matchedRead,
    matchedWrite,
    allowListed: false,
    effortEnforced: Boolean(caps && caps.effortSupported),
    loopBroken: false,
    signature,
  };

  if (isAllowListed(t, policy.allowList)) {
    explain.allowListed = true;
    return { allow: true, reason: 'allow_listed', suggestion, explain };
  }

  const missing = [];
  const hasModel = typeof t.model === 'string' && t.model.trim().length > 0;
  const hasEffort = typeof t.effort === 'string' && t.effort.trim().length > 0;
  const subType = typeof t.subagent_type === 'string' ? t.subagent_type.trim() : '';

  if (!hasModel) missing.push('model');
  if (explain.effortEnforced && !hasEffort) missing.push('effort');
  if (isReadOnly && (!subType || subType === 'general-purpose')) {
    missing.push('lean subagent_type');
  }

  if (missing.length === 0) {
    return { allow: true, reason: 'compliant', suggestion, explain };
  }

  if (typeof opts.recentDenials === 'number' && opts.recentDenials >= 1) {
    explain.loopBroken = true;
    return {
      allow: true,
      loopBroken: true,
      reason: 'loop_breaker_override',
      suggestion,
      explain,
    };
  }

  const altText = cls.alt ? ` (or ${cls.alt})` : '';
  const staleNote = opts.stale ? ' NOTE: policy looks stale; run subagent-gate doctor.' : '';
  const reason = `subagent-gate: spawn NOT started. Missing ${missing.join(', ')}. Suggested: {model:"${suggestion.model}", effort:"${suggestion.effort}", subagent_type:"${suggestion.subagent_type}"${altText}}. Re-issue the Agent call with these fields set.${staleNote}`;

  return {
    allow: false,
    reason,
    missing,
    suggestion,
    explain,
  };
}
