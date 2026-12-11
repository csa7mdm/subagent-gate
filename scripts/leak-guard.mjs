import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCAN_DIRS = ['bin', 'src', 'docs', 'presets', 'schemas', 'bench', 'scripts', '.github'];
const ROOT_FILES = ['README.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'FOUNDER-QUEUE.md', 'LICENSE', 'package.json'];
const TEXT_EXT_RE = /\.(mjs|js|json|md|yml|yaml|txt)$/i;

const RULES = [
  { id: 'em_dash', re: /\u2014/ },
  { id: 'win_user_path', re: /[A-Za-z]:\\Users\\[A-Za-z0-9._-]+/ },
  { id: 'unix_home_path', re: /\/(?:home|Users)\/[A-Za-z0-9._-]+\// },
  { id: 'private_workspace_path', re: /[DEF]:\\workspace\\/i },
  { id: 'internal_brain_ref', re: /\b(?:mizan-brain-hub|FOUNDER-ACCESS\.md|FLEET-STATUS\.json)\b/i },
];

const SELF_FILE = path.normalize(path.join('scripts', 'leak-guard.mjs'));

function walkFiles(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '_scratch') continue;
      walkFiles(full, acc);
    } else if (entry.isFile() && TEXT_EXT_RE.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

export function runLeakGuard(rootDir = ROOT) {
  const files = [];
  for (const d of SCAN_DIRS) {
    walkFiles(path.join(rootDir, d), files);
  }
  for (const f of ROOT_FILES) {
    const full = path.join(rootDir, f);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) files.push(full);
  }

  const violations = [];
  for (const file of files) {
    const rel = path.normalize(path.relative(rootDir, file));
    if (rel === SELF_FILE) continue;
    const raw = fs.readFileSync(file, 'utf8');
    const lines = raw.split(/\r?\n/);
    lines.forEach((line, idx) => {
      for (const rule of RULES) {
        if (rule.re.test(line)) {
          violations.push(`${rule.id}:${rel.replace(/\\/g, '/')}:${idx + 1}`);
        }
      }
    });
  }

  return { ok: violations.length === 0, filesScanned: files.length, violations };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = runLeakGuard();
  process.stdout.write(`${JSON.stringify(res)}\n`);
  process.exit(res.ok ? 0 : 1);
}
