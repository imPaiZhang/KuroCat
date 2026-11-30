#!/usr/bin/env node
// Re-run the baseline and compare against baselines/ (or --against DIR).
//   node tests/baseline/check.mjs [--only REGEX] [--shard k/n] [--jobs N] [--skip-build] [--out DIR] [--resume] [--budget SEC]
//   node tests/baseline/check.mjs --compare-only DIR      # compare an existing run dir, no browser
//
// Pass criteria (B0 / "搬家" batches):
//   * meta identical (scenario, stage, RNG call count, timers, Chromium/WebGL, font fingerprint)
//   * state hash chain (every frame, every scalar engine field) identical
//   * event timeline + 10 Hz samples identical
//   * 2D checkpoints: pixel SHA-256 identical
//   * 3D checkpoints: pixel SHA-256 identical, or — when full PNGs of both runs exist
//     locally — pixelmatch(threshold 0) diff ratio ≤ 0.05 % (SwiftShader tolerance)
import fs from 'node:fs';
import path from 'node:path';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { BASELINE_DIR, FULL_DIR, OUT_DIR, build, listUnitsIn, parseArgs, readJson, runUnits, writeUnit } from './lib.mjs';

const argv = process.argv.slice(2);
const args = parseArgs(argv);
const ai = argv.indexOf('--against');
const against = ai >= 0 ? path.resolve(argv[ai + 1]) : BASELINE_DIR;
const ci = argv.indexOf('--compare-only');
const compareOnly = ci >= 0 ? path.resolve(argv[ci + 1]) : null;
const TOL_3D = 0.0005;
const summary = { ok: 0, tol: 0, fail: 0, missing: 0 };

const candDir = compareOnly || args.out || path.join(OUT_DIR, 'check');
const fullOf = (dir) => path.join(FULL_DIR, path.basename(dir));

if (!compareOnly) {
  if (!args.skipBuild) build();
  fs.mkdirSync(candDir, { recursive: true });
  const doneSet = args.resume ? new Set(listUnitsIn(candDir)) : null;
  if (doneSet) for (const u of doneSet) if (!args.only || args.only.test(u)) report(u, compareUnit(u));
  const info = await runUnits({ filter: args.only, shard: args.shard, jobs: args.jobs, dpr: args.dpr, skip: doneSet, budgetSec: args.budgetSec }, async (res) => {
    if (res.error) {
      console.error(`✗ ${res.unit}: run error ${res.error.split('\n')[0]}`);
      process.exitCode = 1;
      return;
    }
    writeUnit(res, candDir, fullOf(candDir));
    const verdict = compareUnit(res.unit);
    report(res.unit, verdict);
  });
  if (info.remaining) console.log(`PARTIAL: budget hit, ${info.remaining} units not run yet — rerun with --resume`);
} else {
  const base = readJson(path.join(against, 'manifest.json'), { units: {} });
  let units = Object.keys(base.units);
  if (args.only) units = units.filter((u) => args.only.test(u));
  if (args.shard) units = units.filter((_, i) => i % args.shard.n === args.shard.k - 1);
  for (const u of units) report(u, compareUnit(u));
}

const s = summary;
console.log(`\n${s.ok} identical, ${s.tol} within 3D tolerance, ${s.fail} FAILED, ${s.missing} missing (of ${s.ok + s.tol + s.fail + s.missing})`);
if (s.fail || s.missing) process.exitCode = 1;

// ---------------------------------------------------------------------------------------
function report(unit, v) {
  if (v.status === 'missing') summary.missing++;
  else if (v.status === 'ok') summary.ok++;
  else if (v.status === 'tolerated') summary.tol++;
  else summary.fail++;
  const icon = { ok: '✓', tolerated: '≈', missing: '?', fail: '✗' }[v.status];
  console.log(`${icon} ${unit}${v.notes.length ? '\n    ' + v.notes.join('\n    ') : ''}`);
}

function loadTrace(dir, unit) {
  return readJson(path.join(dir, unit, 'trace.json'), null);
}

function firstDiff(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) return i;
  return -1;
}

function compareUnit(unit) {
  const notes = [];
  const A = loadTrace(against, unit);
  const B = loadTrace(candDir, unit);
  if (!A || !B) return { status: 'missing', notes: [!A ? 'no baseline' : 'no candidate'] };
  let fail = false;
  let tolerated = false;

  for (const k of new Set([...Object.keys(A.meta), ...Object.keys(B.meta)])) {
    if (JSON.stringify(A.meta[k]) !== JSON.stringify(B.meta[k])) {
      fail = true;
      notes.push(`meta.${k} differs: ${JSON.stringify(A.meta[k])} → ${JSON.stringify(B.meta[k])}${k === 'fonts' ? ' (installed fonts changed — see README)' : ''}`);
    }
  }
  if (A.finalHash !== B.finalHash) {
    fail = true;
    const i = firstDiff(A.hashes, B.hashes);
    const t = A.samples[i]?.t ?? '?';
    notes.push(`state hash chain diverges by t≈${t}ms (sample #${i})`);
  }
  const ei = firstDiff(A.events, B.events);
  if (ei >= 0) {
    fail = true;
    notes.push(`event timeline differs at #${ei}: base=${JSON.stringify(A.events[ei])} cand=${JSON.stringify(B.events[ei])}`);
  }
  const si = firstDiff(A.samples, B.samples);
  if (si >= 0) {
    fail = true;
    const a = A.samples[si] || {};
    const b = B.samples[si] || {};
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
    notes.push(`samples differ at t=${a.t ?? b.t}ms: ${keys.slice(0, 6).map((k) => `${k} ${JSON.stringify(a[k])}→${JSON.stringify(b[k])}`).join('; ')}`);
  }

  const is3d = unit.startsWith('3d/');
  const bcp = new Map(B.checkpoints.map((c) => [c.t, c]));
  for (const ca of A.checkpoints) {
    const cb = bcp.get(ca.t);
    if (!cb) {
      fail = true;
      notes.push(`checkpoint t=${ca.t} missing`);
      continue;
    }
    if (ca.pixelSha256 === cb.pixelSha256) continue;
    const name = `t${String(ca.t).padStart(5, '0')}.png`;
    const pa = path.join(fullOf(against), unit, name);
    const pb = path.join(fullOf(candDir), unit, name);
    if (fs.existsSync(pa) && fs.existsSync(pb)) {
      const ia = PNG.sync.read(fs.readFileSync(pa));
      const ib = PNG.sync.read(fs.readFileSync(pb));
      if (ia.width !== ib.width || ia.height !== ib.height) {
        fail = true;
        notes.push(`checkpoint t=${ca.t}: size ${ia.width}x${ia.height} vs ${ib.width}x${ib.height}`);
        continue;
      }
      const diff = new PNG({ width: ia.width, height: ia.height });
      const n = pixelmatch(ia.data, ib.data, diff.data, ia.width, ia.height, { threshold: 0, includeAA: true });
      const ratio = n / (ia.width * ia.height);
      const dpath = path.join(OUT_DIR, 'diff', unit, name);
      fs.mkdirSync(path.dirname(dpath), { recursive: true });
      fs.writeFileSync(dpath, PNG.sync.write(diff));
      const msg = `checkpoint t=${ca.t}: ${n} px differ (${(ratio * 100).toFixed(4)}%) → ${path.relative(process.cwd(), dpath)}`;
      if (is3d && ratio <= TOL_3D) {
        tolerated = true;
        notes.push(msg + ' [3D tolerance]');
      } else {
        fail = true;
        notes.push(msg);
      }
    } else {
      fail = true;
      notes.push(`checkpoint t=${ca.t}: pixel SHA differs (no local full-res PNGs to measure)`);
    }
  }
  return { status: fail ? 'fail' : tolerated ? 'tolerated' : 'ok', notes };
}
