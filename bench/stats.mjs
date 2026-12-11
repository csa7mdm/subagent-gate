import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function median(values) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function bootstrapMedianCI(values, opts = {}) {
  const resamples = opts.resamples ?? 10000;
  const seed = opts.seed ?? 42;
  const alpha = opts.alpha ?? 0.05;

  if (!Array.isArray(values) || values.length === 0) {
    return { n: 0, median: null, ci95: [null, null], meetsMinSample: false };
  }

  const rng = mulberry32(seed);
  const n = values.length;
  const sampleMedians = new Array(resamples);
  const sample = new Array(n);

  for (let r = 0; r < resamples; r++) {
    for (let i = 0; i < n; i++) {
      sample[i] = values[Math.floor(rng() * n)];
    }
    sampleMedians[r] = median(sample);
  }
  sampleMedians.sort((a, b) => a - b);

  const loIdx = Math.max(0, Math.floor((alpha / 2) * resamples));
  const hiIdx = Math.min(resamples - 1, Math.floor((1 - alpha / 2) * resamples));

  return {
    n,
    median: Number(median(values).toFixed(4)),
    ci95: [
      Number(sampleMedians[loIdx].toFixed(4)),
      Number(sampleMedians[hiIdx].toFixed(4)),
    ],
    meetsMinSample: n >= 30,
  };
}

export function summarizePairedRuns(pairs, opts = {}) {
  if (!Array.isArray(pairs) || pairs.length === 0) {
    return {
      n: 0,
      meetsMinSample: false,
      status: 'unmeasured',
      deltaMedian: null,
      ci95: [null, null],
    };
  }
  const deltas = [];
  for (const p of pairs) {
    if (typeof p?.off === 'number' && typeof p?.on === 'number' && Number.isFinite(p.off) && Number.isFinite(p.on)) {
      deltas.push(p.off - p.on);
    }
  }
  const boot = bootstrapMedianCI(deltas, opts);
  return {
    n: boot.n,
    meetsMinSample: boot.meetsMinSample,
    status: boot.meetsMinSample ? 'measured' : 'unmeasured_under_30_pairs',
    deltaMedian: boot.median,
    ci95: boot.ci95,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--selftest')) {
    const sample = [10, 12, 11, 15, 14, 13, 12, 16, 11, 14];
    const res = bootstrapMedianCI(sample, { resamples: 2000, seed: 42 });
    const ok = res.n === 10 && res.median === 12.5 && res.ci95[0] <= res.median && res.ci95[1] >= res.median && res.meetsMinSample === false;
    process.stdout.write(`${JSON.stringify({ ok, selftest: res })}\n`);
    process.exit(ok ? 0 : 1);
  }
  const idx = args.indexOf('--input');
  if (idx !== -1 && args[idx + 1]) {
    const raw = JSON.parse(fs.readFileSync(args[idx + 1], 'utf8'));
    const summary = summarizePairedRuns(raw.pairs || []);
    process.stdout.write(`${JSON.stringify(summary)}\n`);
    process.exit(0);
  }
  process.stdout.write('Usage: node bench/stats.mjs --selftest | --input <paired-results.json>\n');
}
