import fs from 'node:fs';
import { readJsonFile } from '../core/validate.mjs';
import { importFromTool, SUPPORTED_IMPORT_TOOLS } from '../core/importer.mjs';

export async function run(parsed) {
  const flags = parsed?.flags || {};
  const tool = flags.from;
  const inputPath = flags.input || parsed?.positionals?.[0];

  if (!tool || !SUPPORTED_IMPORT_TOOLS.includes(tool)) {
    const msg = {
      ok: false,
      error: 'unsupported_import_format',
      supported: SUPPORTED_IMPORT_TOOLS,
    };
    process.stderr.write(`${JSON.stringify(msg)}\n`);
    return 1;
  }

  if (!inputPath || !fs.existsSync(inputPath)) {
    process.stderr.write(`${JSON.stringify({ ok: false, error: 'input_file_not_found' })}\n`);
    return 1;
  }

  let sourceObj;
  try {
    sourceObj = readJsonFile(inputPath);
  } catch {
    process.stderr.write(`${JSON.stringify({ ok: false, error: 'unreadable_input_json' })}\n`);
    return 1;
  }

  const res = importFromTool(tool, sourceObj);
  if (!res.ok) {
    process.stderr.write(`${JSON.stringify(res)}\n`);
    return 1;
  }

  const payload = {
    ok: true,
    dryRun: true,
    from: tool,
    policy: res.policy,
  };

  if (flags.json) {
    process.stdout.write(`${JSON.stringify(payload)}\n`);
  } else {
    process.stdout.write(`# Dry-run import from ${tool} (source untouched)\n${JSON.stringify(res.policy, null, 2)}\n`);
  }
  return 0;
}
