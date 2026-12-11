import fs from 'node:fs';
import path from 'node:path';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function sanitizeObject(value) {
  if (Array.isArray(value)) return value.map(sanitizeObject);
  if (value && typeof value === 'object') {
    const out = Object.create(null);
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      out[k] = sanitizeObject(v);
    }
    return Object.assign({}, out);
  }
  return value;
}

export function parseJsonSafe(raw) {
  if (typeof raw !== 'string') throw new Error('JSON input must be a string');
  const clean = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  return sanitizeObject(JSON.parse(clean));
}

export function readJsonFile(filePath, maxBytes = 1024 * 1024) {
  const st = fs.statSync(filePath);
  if (st.size > maxBytes) {
    throw new Error(`JSON file exceeds max size (${maxBytes} bytes)`);
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  return parseJsonSafe(raw);
}

export function isSymlinkSafe(targetPath) {
  try {
    const st = fs.lstatSync(targetPath);
    return !st.isSymbolicLink();
  } catch (err) {
    return Boolean(err && err.code === 'ENOENT');
  }
}

export function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  if (!isSymlinkSafe(dir) || !isSymlinkSafe(filePath)) {
    throw new Error('symlink_refused');
  }
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, filePath);
}

function checkType(val, expected) {
  if (expected === 'array') return Array.isArray(val);
  if (expected === 'null') return val === null;
  if (expected === 'integer') return typeof val === 'number' && Number.isInteger(val);
  if (expected === 'object') return val !== null && typeof val === 'object' && !Array.isArray(val);
  return typeof val === expected;
}

export function validateSchema(data, schema, loc = '$') {
  const errors = [];
  if (!schema || typeof schema !== 'object') return errors;

  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => checkType(data, t))) {
      errors.push(`${loc}: expected ${types.join('|')}`);
      return errors;
    }
  }
  if (schema.enum && !schema.enum.includes(data)) {
    errors.push(`${loc}: value must be one of ${schema.enum.join(', ')}`);
  }
  if (typeof data === 'string') {
    if (schema.minLength !== undefined && data.length < schema.minLength) {
      errors.push(`${loc}: length must be >= ${schema.minLength}`);
    }
    if (schema.maxLength !== undefined && data.length > schema.maxLength) {
      errors.push(`${loc}: length must be <= ${schema.maxLength}`);
    }
  }
  if (typeof data === 'number') {
    if (schema.minimum !== undefined && data < schema.minimum) {
      errors.push(`${loc}: must be >= ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && data > schema.maximum) {
      errors.push(`${loc}: must be <= ${schema.maximum}`);
    }
  }
  if (Array.isArray(data) && schema.items) {
    if (schema.minItems !== undefined && data.length < schema.minItems) {
      errors.push(`${loc}: must have >= ${schema.minItems} items`);
    }
    data.forEach((item, idx) => {
      errors.push(...validateSchema(item, schema.items, `${loc}[${idx}]`));
    });
  }
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    if (Array.isArray(schema.required)) {
      for (const req of schema.required) {
        if (!Object.prototype.hasOwnProperty.call(data, req)) {
          errors.push(`${loc}: missing required property "${req}"`);
        }
      }
    }
    const props = schema.properties || {};
    for (const [k, v] of Object.entries(data)) {
      if (Object.prototype.hasOwnProperty.call(props, k)) {
        errors.push(...validateSchema(v, props[k], `${loc}.${k}`));
      } else if (schema.additionalProperties === false) {
        errors.push(`${loc}: unexpected property "${k}"`);
      } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        errors.push(...validateSchema(v, schema.additionalProperties, `${loc}.${k}`));
      }
    }
  }
  return errors;
}

export function parseArgs(argv) {
  const flags = Object.create(null);
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (tok.startsWith('--')) {
      const eq = tok.indexOf('=');
      if (eq !== -1) {
        flags[tok.slice(2, eq)] = tok.slice(eq + 1);
      } else {
        const key = tok.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('-')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (tok.startsWith('-') && tok.length === 2) {
      flags[tok.slice(1)] = true;
    } else {
      positionals.push(tok);
    }
  }
  return { flags: Object.assign({}, flags), positionals };
}
