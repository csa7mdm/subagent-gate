import fs from 'node:fs';
import { readLogEntries } from './log.mjs';
import { discoverTranscriptFiles, parseTranscriptFile } from './transcript.mjs';

function round2(n) {
  return Math.round(n * 100) / 100;
}

export function computePercentile(values, p) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return round2(sorted[Math.max(0, idx)]);
}

function inc(map, key) {
  if (typeof key !== 'string' || key.length === 0) return;
  map[key] = (map[key] || 0) + 1;
}

export function buildReport(opts = {}) {
  const logPath = opts.logPath || null;
  const transcriptsDir = opts.transcriptsDir || null;

  let total = 0;
  let allowed = 0;
  let denied = 0;
  let wouldDeny = 0;
  let failOpen = 0;
  let retriesAfterDeny = 0;
  let corruptedLines = 0;

  const byClass = {};
  const byModel = {};
  const byEffort = {};
  const latencies = [];
  const deniedClasses = new Set();
  const deniedSignatures = new Set();

  if (logPath && fs.existsSync(logPath)) {
    for (const item of readLogEntries(logPath)) {
      if (!item.ok) {
        corruptedLines++;
        continue;
      }
      const e = item.entry;
      total++;
      if (e.event === 'deny') {
        denied++;
        if (e.signature) deniedSignatures.add(e.signature);
        if (e.class) deniedClasses.add(e.class);
      } else if (e.event === 'would_deny') {
        wouldDeny++;
      } else if (e.event === 'fail_open') {
        failOpen++;
      } else if (e.event === 'allow' || e.event === 'allow_loop_break') {
        allowed++;
        if (e.signature && deniedSignatures.has(e.signature)) {
          retriesAfterDeny++;
          deniedSignatures.delete(e.signature);
        } else if (e.class && deniedClasses.has(e.class)) {
          retriesAfterDeny++;
          deniedClasses.delete(e.class);
        }
      }

      inc(byClass, e.class);
      inc(byModel, e.model);
      inc(byEffort, e.effort);
      if (typeof e.latencyMs === 'number' && Number.isFinite(e.latencyMs)) {
        latencies.push(e.latencyMs);
      }
    }
  }

  let inputTokens = null;
  let outputTokens = null;
  let cacheReadTokens = null;
  const costUsd = null;

  if (transcriptsDir && fs.existsSync(transcriptsDir)) {
    const { files } = discoverTranscriptFiles(transcriptsDir);
    for (const file of files) {
      const parsed = parseTranscriptFile(file);
      if (!parsed.ok) continue;
      if (parsed.usage.inputTokens !== null) {
        inputTokens = (inputTokens ?? 0) + parsed.usage.inputTokens;
      }
      if (parsed.usage.outputTokens !== null) {
        outputTokens = (outputTokens ?? 0) + parsed.usage.outputTokens;
      }
      if (parsed.usage.cacheReadTokens !== null) {
        cacheReadTokens = (cacheReadTokens ?? 0) + parsed.usage.cacheReadTokens;
      }
    }
  }

  const denyRate = total > 0 ? Number((denied / total).toFixed(4)) : null;

  return {
    total,
    allowed,
    denied,
    wouldDeny,
    failOpen,
    denyRate,
    retriesAfterDeny,
    corruptedLines,
    latencyMs: {
      p50: computePercentile(latencies, 50),
      p95: computePercentile(latencies, 95),
    },
    byClass,
    byModel,
    byEffort,
    usage: {
      inputTokens,
      outputTokens,
      cacheReadTokens,
      costUsd,
    },
  };
}

export function formatReportText(report) {
  if (report.total === 0) {
    return 'subagent-gate report: no decisions recorded yet (usage: inputTokens=null, outputTokens=null, costUsd=null).';
  }
  const lines = [
    `subagent-gate report: total=${report.total} allowed=${report.allowed} denied=${report.denied} wouldDeny=${report.wouldDeny} denyRate=${report.denyRate ?? 'null'} retriesAfterDeny=${report.retriesAfterDeny}`,
    `  latencyMs: p50=${report.latencyMs.p50 ?? 'null'} p95=${report.latencyMs.p95 ?? 'null'}`,
    `  byClass: ${JSON.stringify(report.byClass)}`,
    `  byModel: ${JSON.stringify(report.byModel)}`,
    `  byEffort: ${JSON.stringify(report.byEffort)}`,
    `  usage: inputTokens=${report.usage.inputTokens ?? 'null'} outputTokens=${report.usage.outputTokens ?? 'null'} cacheReadTokens=${report.usage.cacheReadTokens ?? 'null'} costUsd=${report.usage.costUsd ?? 'null'}`,
  ];
  if (report.corruptedLines > 0) {
    lines.push(`  corruptedLinesSkipped: ${report.corruptedLines}`);
  }
  return lines.join('\n');
}
