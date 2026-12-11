import { parseHookInput, readStdinCapped, MAX_STDIN_BYTES } from '../adapters/claude-code.mjs';
import { recordProbeObservation } from '../core/caps.mjs';
import { getDefaultCapsPath } from '../core/platform.mjs';

export async function run(parsed, deps = {}) {
  const flags = parsed?.flags || {};
  const capsPath = flags.out || flags.caps || deps.capsPath || getDefaultCapsPath();
  const nowFn = deps.now || Date.now;
  const ccVersion = flags['cc-version'] || deps.ccVersion || process.env.CLAUDE_CODE_VERSION || null;

  try {
    const input = deps.stdin !== undefined
      ? { oversized: Buffer.byteLength(deps.stdin, 'utf8') > MAX_STDIN_BYTES, raw: deps.stdin }
      : readStdinCapped(MAX_STDIN_BYTES);

    if (input.oversized) {
      return 0;
    }

    const parsedIn = parseHookInput(input.raw);
    if (!parsedIn.ok) {
      return 0;
    }

    const caps = recordProbeObservation(parsedIn.payload, {
      capsPath,
      ccVersion,
      now: nowFn,
    });

    if (flags.json) {
      process.stdout.write(`${JSON.stringify(caps)}\n`);
    }
    return 0;
  } catch {
    return 0;
  }
}
