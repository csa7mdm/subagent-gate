import fs from 'node:fs';
import { readJsonFile } from '../core/validate.mjs';
import { validateRoutingPolicy } from '../core/routing.mjs';

export async function run(parsed) {
  const flags = parsed?.flags || {};
  const filePath = parsed?.positionals?.[0] || flags.file || flags.policy;

  if (!filePath) {
    const out = { valid: false, problems: ['missing policy file path'] };
    process.stdout.write(`${JSON.stringify(out)}\n`);
    return 1;
  }

  if (!fs.existsSync(filePath)) {
    const out = { valid: false, problems: ['policy file not found'] };
    process.stdout.write(`${JSON.stringify(out)}\n`);
    return 1;
  }

  let data;
  try {
    data = readJsonFile(filePath);
  } catch (err) {
    const out = { valid: false, problems: [err?.message || 'failed to parse policy JSON'] };
    process.stdout.write(`${JSON.stringify(out)}\n`);
    return 1;
  }

  const problems = validateRoutingPolicy(data);
  const valid = problems.length === 0;

  if (flags.json) {
    process.stdout.write(`${JSON.stringify({ valid, problems })}\n`);
  } else if (valid) {
    process.stdout.write('valid: policy passes routing.schema.json\n');
  } else {
    process.stdout.write(`invalid: ${problems.join('; ')}\n`);
  }

  return valid ? 0 : 1;
}
