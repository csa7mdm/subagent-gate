import { buildReport, formatReportText } from '../core/report.mjs';
import { getDefaultLogPath } from '../core/platform.mjs';

export async function run(parsed, deps = {}) {
  const flags = parsed?.flags || {};
  const logPath = flags.log || deps.logPath || getDefaultLogPath();
  const transcriptsDir = flags.transcripts || deps.transcriptsDir || null;

  const report = buildReport({ logPath, transcriptsDir });

  if (flags.json) {
    process.stdout.write(`${JSON.stringify(report)}\n`);
  } else {
    process.stdout.write(`${formatReportText(report)}\n`);
  }
  return 0;
}
