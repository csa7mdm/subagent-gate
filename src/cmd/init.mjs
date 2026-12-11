import { buildInitPlan, applyInitPlan } from '../core/doctor.mjs';

export async function run(parsed, deps = {}) {
  const flags = parsed?.flags || {};
  const settingsPath = flags.settings || deps.settingsPath || undefined;
  const plan = buildInitPlan(settingsPath, { command: flags.command });

  if (!plan.ok) {
    process.stderr.write(`${JSON.stringify({ error: plan.error })}\n`);
    return 1;
  }

  process.stdout.write(`${plan.diff}\n`);

  if (!flags.apply) {
    if (plan.alreadyInstalled) {
      process.stdout.write('\nsubagent-gate hook is already present. No changes written.\n');
    } else {
      process.stdout.write('\nDry-run diff only. Re-run with --apply --yes to write settings.json (with backup).\n');
    }
    return 0;
  }

  if (plan.alreadyInstalled) {
    process.stdout.write('\nsubagent-gate hook is already present. No changes written.\n');
    return 0;
  }

  if (!flags.yes) {
    process.stderr.write('Refusing to modify settings.json without --yes confirmation.\n');
    return 2;
  }

  const applied = applyInitPlan(plan, { now: deps.now });
  if (!applied.ok) {
    process.stderr.write(`${JSON.stringify({ error: applied.error })}\n`);
    return 1;
  }
  process.stdout.write('\nUpdated settings.json successfully.\n');
  return 0;
}
