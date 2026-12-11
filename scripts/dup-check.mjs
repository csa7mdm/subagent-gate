import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCAN_DIRS = ['bin', 'src'];
const PLATFORM_FILE = path.normalize(path.join('src', 'core', 'platform.mjs'));

function walkMjs(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkMjs(full, acc);
    else if (entry.isFile() && entry.name.endsWith('.mjs')) acc.push(full);
  }
  return acc;
}

function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ''))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

function extractFunctionBodies(src, relPath) {
  const clean = stripComments(src);
  const results = [];
  const fnRe = /(?:function\s+[A-Za-z0-9_$]*\s*\([^)]*\)|=>)\s*\{/g;
  let match;
  while ((match = fnRe.exec(clean)) !== null) {
    const openIdx = clean.indexOf('{', match.index);
    let depth = 1;
    let i = openIdx + 1;
    while (i < clean.length && depth > 0) {
      if (clean[i] === '{') depth++;
      else if (clean[i] === '}') depth--;
      i++;
    }
    if (depth !== 0) continue;
    const body = clean.slice(openIdx + 1, i - 1);
    const lines = body
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 6) continue;
    const lineNum = clean.slice(0, match.index).split(/\r?\n/).length;
    const hash = crypto.createHash('sha256').update(lines.join('\n')).digest('hex');
    results.push({ relPath, lineNum, hash, lineCount: lines.length });
  }
  return results;
}

export function runDupCheck(rootDir = ROOT) {
  const files = SCAN_DIRS.flatMap((d) => walkMjs(path.join(rootDir, d)));
  const errors = [];
  const seen = new Map();

  for (const file of files) {
    const rel = path.normalize(path.relative(rootDir, file));
    const raw = fs.readFileSync(file, 'utf8');
    if (rel !== PLATFORM_FILE) {
      const lines = raw.split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (/\bprocess\.platform\b|\bos\.homedir\b/.test(line)) {
          errors.push(`platform_leak:${rel}:${idx + 1}`);
        }
      });
    }
    for (const fn of extractFunctionBodies(raw, rel)) {
      if (seen.has(fn.hash)) {
        const first = seen.get(fn.hash);
        errors.push(`duplicate_body:${first.relPath}:${first.lineNum}==${fn.relPath}:${fn.lineNum} (${fn.lineCount} lines)`);
      } else {
        seen.set(fn.hash, fn);
      }
    }
  }
  return { ok: errors.length === 0, filesScanned: files.length, errors };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = runDupCheck();
  process.stdout.write(`${JSON.stringify(res)}\n`);
  process.exit(res.ok ? 0 : 1);
}
