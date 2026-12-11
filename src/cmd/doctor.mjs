import { runDoctorChecks, formatSanitizedReport } from '../core/doctor.mjs';

export async function run(parsed, deps = {}) {
  const flags = parsed?.flags || {};
  const result = runDoctorChecks({
    settingsPath: flags.settings || deps.settingsPath,
    policyPath: flags.policy || deps.policyPath,
    capsPath: flags.caps || deps.capsPath,
    logPath: flags.log || deps.logPath,
    cwd: deps.cwd || process.cwd(),
  });

  if (flags.report) {
    process.stdout.write(`${formatSanitizedReport(result)}\n`);
  } else if (flags.json) {
    process.stdout.write(`${JSON.stringify({ ok: result.ok, checks: result.checks })}\n`);
  } else {
    const lines = result.checks.map((c) => `[${c.status}] ${c.id}: ${c.reason}`);
    process.stdout.write(`${lines.join('\n')}\n`);
  }

  return result.ok ? 0 : 1;
}
