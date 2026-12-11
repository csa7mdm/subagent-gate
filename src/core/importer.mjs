import { loadPreset, mergePolicy, validateRoutingPolicy } from './routing.mjs';

export const SUPPORTED_IMPORT_TOOLS = ['better-model', 'subagent-tuner', 'claude-code-router'];

function pickStr(val) {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
}

function mapBetterModel(src) {
  const t = src.tiers || src.models;
  if (!t || typeof t !== 'object') return null;
  const tiers = {};
  if (pickStr(t.cheap || t.fast)) tiers.cheap = pickStr(t.cheap || t.fast);
  if (pickStr(t.mid || t.standard)) tiers.mid = pickStr(t.mid || t.standard);
  if (pickStr(t.top || t.heavy)) tiers.top = pickStr(t.top || t.heavy);
  if (Object.keys(tiers).length === 0) return null;
  const out = { tiers };
  if (Array.isArray(src.allowList)) out.allowList = src.allowList;
  return out;
}

function mapSubagentTuner(src) {
  const r = src.routing || src.classes;
  if (!r || typeof r !== 'object') return null;
  const tiers = {};
  const classes = {};
  const ro = r.readOnly || r['read-only'];
  if (ro && typeof ro === 'object') {
    if (pickStr(ro.model)) tiers.cheap = pickStr(ro.model);
    classes['read-only'] = {
      tier: 'cheap',
      effort: pickStr(ro.effort) || 'low',
      agentType: pickStr(ro.agentType) || 'mapper',
    };
  }
  const wk = r.work;
  if (wk && typeof wk === 'object') {
    if (pickStr(wk.model)) tiers.mid = pickStr(wk.model);
    classes.work = {
      tier: 'mid',
      effort: pickStr(wk.effort) || 'medium',
      agentType: pickStr(wk.agentType) || 'general-purpose',
    };
  }
  if (Object.keys(classes).length === 0 && Object.keys(tiers).length === 0) return null;
  const out = {};
  if (Object.keys(tiers).length > 0) out.tiers = tiers;
  if (Object.keys(classes).length > 0) out.classes = classes;
  return out;
}

function mapClaudeCodeRouter(src) {
  const r = src.Router || src.router;
  if (!r || typeof r !== 'object') return null;
  const tiers = {};
  if (pickStr(r.background)) tiers.cheap = pickStr(r.background);
  if (pickStr(r.default)) tiers.mid = pickStr(r.default);
  if (pickStr(r.think)) tiers.top = pickStr(r.think);
  if (Object.keys(tiers).length === 0) return null;
  return { tiers };
}

export function importFromTool(tool, sourceObj) {
  if (!SUPPORTED_IMPORT_TOOLS.includes(tool)) {
    return {
      ok: false,
      error: 'unsupported_import_format',
      supported: SUPPORTED_IMPORT_TOOLS,
    };
  }
  if (!sourceObj || typeof sourceObj !== 'object' || Array.isArray(sourceObj)) {
    return { ok: false, error: 'invalid_source_object' };
  }

  let mapped = null;
  if (tool === 'better-model') mapped = mapBetterModel(sourceObj);
  else if (tool === 'subagent-tuner') mapped = mapSubagentTuner(sourceObj);
  else if (tool === 'claude-code-router') mapped = mapClaudeCodeRouter(sourceObj);

  if (!mapped) {
    return { ok: false, error: 'unrecognized_source_shape', tool };
  }

  const base = loadPreset('balanced');
  const policy = mergePolicy(base, mapped);
  const errors = validateRoutingPolicy(policy);
  if (errors.length > 0) {
    return { ok: false, error: 'mapped_policy_invalid', problems: errors };
  }

  return { ok: true, tool, policy };
}
