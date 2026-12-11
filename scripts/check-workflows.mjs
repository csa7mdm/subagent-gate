import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHA_PIN_RE = /@[0-9a-f]{40}(?:\s|#|$)/;

export function checkWorkflowContent(relPath, raw) {
  const errors = [];
  const text = String(raw || '').replace(/\r\n/g, '\n');
  const lines = text.split('\n');

  if (!/^name:\s*\S+/m.test(text)) errors.push(`${relPath}:missing_name`);
  if (!/^on:\s*/m.test(text)) errors.push(`${relPath}:missing_on`);
  if (!/^jobs:\s*/m.test(text)) errors.push(`${relPath}:missing_jobs`);
  if (!/^permissions:\s*read-all\s*$/m.test(text)) {
    errors.push(`${relPath}:missing_top_level_permissions_read_all`);
  }

  lines.forEach((line, idx) => {
    if (/^\t+/.test(line)) {
      errors.push(`${relPath}:${idx + 1}:tab_indentation`);
    }
    const usesMatch = /^\s*-?\s*uses:\s*([^\s#]+)/.exec(line);
    if (usesMatch) {
      const ref = usesMatch[1].replace(/^['"]|['"]$/g, '');
      if (!ref.startsWith('./') && !SHA_PIN_RE.test(ref)) {
        errors.push(`${relPath}:${idx + 1}:unpinned_action:${ref}`);
      }
    }
  });

  return errors;
}

export function checkWorkflows(rootDir = ROOT) {
  const wfDir = path.join(rootDir, '.github', 'workflows');
  if (!fs.existsSync(wfDir)) {
    return { ok: false, filesChecked: 0, errors: ['missing_workflows_dir'] };
  }
  const files = fs.readdirSync(wfDir)
    .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
    .sort();
  const errors = [];
  for (const file of files) {
    const full = path.join(wfDir, file);
    const rel = path.join('.github', 'workflows', file).replace(/\\/g, '/');
    const raw = fs.readFileSync(full, 'utf8');
    errors.push(...checkWorkflowContent(rel, raw));
  }
  return { ok: errors.length === 0, filesChecked: files.length, errors };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = checkWorkflows();
  process.stdout.write(`${JSON.stringify(res)}\n`);
  process.exit(res.ok ? 0 : 1);
}
