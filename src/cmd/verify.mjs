import { verifyTranscripts } from '../core/transcript.mjs';
import { getDefaultLogPath } from '../core/platform.mjs';

export async function run(parsed, deps = {}) {
  const flags = parsed?.flags || {};
  const dir = flags.dir || deps.dir || undefined;
  const logPath = flags.log || deps.logPath || getDefaultLogPath();

  const report = verifyTranscripts({ dir, logPath });

  if (flags.json) {
    process.stdout.write(`${JSON.stringify({
      checked: report.checked,
      matched: report.matched,
      mismatched: report.mismatched,
      unknown: report.unknown,
      items: report.items,
    })}\n`);
  } else {
    const lines = [
      `subagent-gate verify: checked=${report.checked} matched=${report.matched} mismatched=${report.mismatched} unknown=${report.unknown}`,
    ];
    for (const item of report.items) {
      lines.push(
        `  [${item.status}] ${item.id}: requested={model:${item.requested.model ?? 'null'},effort:${item.requested.effort ?? 'null'}} served={model:${item.served.model ?? 'null'},effort:${item.served.effort ?? 'null'}}`,
      );
    }
    process.stdout.write(`${lines.join('\n')}\n`);
  }

  return report.mismatched > 0 ? 1 : 0;
}
