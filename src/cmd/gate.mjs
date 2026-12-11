import fs from 'node:fs';
import { decide, DEFAULT_POLICY } from '../core/decide.mjs';
import { loadRouting } from '../core/routing.mjs';
import { parseHookInput, formatHookOutput, readStdinCapped, MAX_STDIN_BYTES } from '../adapters/claude-code.mjs';
import { appendLogEntry, countRecentDenials } from '../core/log.mjs';
import { getDefaultLogPath, getDefaultCapsPath } from '../core/platform.mjs';

const LOOP_WINDOW_MS = 10 * 60 * 1000;

export async function run(parsed, deps = {}) {
  const start = performance.now();
  const flags = parsed?.flags || {};
  const logPath = flags.log || deps.logPath || getDefaultLogPath();
  const dryRun = Boolean(flags['dry-run']);
  const explainMode = Boolean(flags.explain);
  const nowFn = deps.now || Date.now;

  try {
    const input = deps.stdin !== undefined
      ? { oversized: Buffer.byteLength(deps.stdin, 'utf8') > MAX_STDIN_BYTES, raw: deps.stdin }
      : readStdinCapped(MAX_STDIN_BYTES);

    if (input.oversized) {
      appendLogEntry(logPath, { event: 'fail_open', reason: 'oversized_stdin', latencyMs: Math.round(performance.now() - start) }, { now: nowFn });
      return 0;
    }

    const parsedIn = parseHookInput(input.raw);
    if (!parsedIn.ok) {
      appendLogEntry(logPath, { event: 'fail_open', reason: parsedIn.reason, latencyMs: Math.round(performance.now() - start) }, { now: nowFn });
      return 0;
    }

    let routing = deps.routing || DEFAULT_POLICY;
    let stale = Boolean(deps.stale);
    if (!deps.routing) {
      try {
        const loaded = loadRouting({ policyPath: flags.policy, cwd: deps.cwd || process.cwd() });
        routing = loaded.policy;
        stale = loaded.stale;
      } catch {
        // Fallback to DEFAULT_POLICY on unreadable policy (fail-open)
      }
    }

    let caps = deps.caps;
    if (!caps) {
      const capsPath = flags.caps || getDefaultCapsPath();
      if (capsPath && fs.existsSync(capsPath)) {
        const { loadCapabilities, isEffortEnforced } = await import('../core/caps.mjs');
        const loadedCaps = loadCapabilities(capsPath);
        caps = { ...loadedCaps.caps, effortSupported: isEffortEnforced(loadedCaps.caps) };
      } else {
        caps = { effortSupported: true };
      }
    }
    const firstPass = decide(parsedIn.payload, routing, caps, { stale });
    let result = firstPass;

    if (!firstPass.allow && firstPass.explain?.signature) {
      const recent = countRecentDenials(logPath, firstPass.explain.signature, LOOP_WINDOW_MS, nowFn());
      if (recent >= 1) {
        result = decide(parsedIn.payload, routing, caps, { stale, recentDenials: recent });
      }
    }

    const latencyMs = Math.round((performance.now() - start) * 100) / 100;
    if (explainMode) {
      process.stdout.write(`${JSON.stringify({ decision: result.allow ? 'allow' : 'deny', ...result.explain, reason: result.reason, suggestion: result.suggestion })}\n`);
      return 0;
    }

    const event = result.allow
      ? (result.loopBroken ? 'allow_loop_break' : 'allow')
      : (dryRun ? 'would_deny' : 'deny');

    appendLogEntry(logPath, {
      event,
      class: result.explain?.class || null,
      signature: result.explain?.signature || null,
      model: parsedIn.payload.tool_input?.model || null,
      effort: parsedIn.payload.tool_input?.effort || null,
      subagent_type: parsedIn.payload.tool_input?.subagent_type || null,
      reason: result.reason || null,
      latencyMs,
    }, { now: nowFn });

    if (!dryRun) {
      const out = formatHookOutput(result);
      if (out) process.stdout.write(out);
    }
    return 0;
  } catch (err) {
    appendLogEntry(logPath, { event: 'fail_open', reason: err?.message || 'unexpected_error' }, { now: nowFn });
    return 0;
  }
}
