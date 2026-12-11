#!/usr/bin/env node
import { parseArgs } from '../src/core/validate.mjs';

const COMMANDS = {
  gate: '../src/cmd/gate.mjs',
  verify: '../src/cmd/verify.mjs',
  probe: '../src/cmd/probe.mjs',
  init: '../src/cmd/init.mjs',
  doctor: '../src/cmd/doctor.mjs',
  report: '../src/cmd/report.mjs',
  check: '../src/cmd/check.mjs',
  import: '../src/cmd/import.mjs',
  update: '../src/cmd/update.mjs',
};

const HELP = [
  'subagent-gate v0.1.0',
  'Usage: subagent-gate <command> [options]',
  '',
  'Commands:',
  '  gate      PreToolUse hook gate (reads stdin JSON)',
  '  verify    Verify requested vs served subagent transcripts',
  '  probe     Capture supported tool_input keys (keys only)',
  '  init      Print Claude Code settings.json hook diff',
  '  doctor    Run local environment and policy checks',
  '  report    Print decision log summary report',
  '  check     Validate a policy JSON file in CI',
  '  import    Dry-run import from supported routing tools',
  '  update    Fetch and verify signed update manifest',
].join('\n');

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h') {
    process.stdout.write(`${HELP}\n`);
    process.exit(0);
  }

  const cmd = argv[0];
  const modPath = COMMANDS[cmd];
  if (!modPath) {
    process.stderr.write(`${JSON.stringify({ error: 'unknown_command', cmd })}\n`);
    process.exit(2);
  }

  let mod;
  try {
    mod = await import(modPath);
  } catch (err) {
    if (err && err.code === 'ERR_MODULE_NOT_FOUND') {
      process.stderr.write(`${JSON.stringify({ error: 'command_not_implemented', cmd })}\n`);
      process.exit(2);
    }
    throw err;
  }

  const parsed = parseArgs(argv.slice(1));
  const code = await mod.run(parsed);
  process.exit(typeof code === 'number' ? code : 0);
}

main().catch((err) => {
  process.stderr.write(`${JSON.stringify({ error: 'cli_fatal', message: err?.message || String(err) })}\n`);
  process.exit(1);
});
