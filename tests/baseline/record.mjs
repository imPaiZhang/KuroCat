#!/usr/bin/env node
// Record the behaviour baseline into baselines/ (or --out DIR).
//   node tests/baseline/record.mjs [--only REGEX] [--shard k/n] [--jobs N] [--skip-build] [--out DIR] [--resume] [--budget SEC]
// --resume skips units that already have a trace.json; --budget stops starting new units after SEC seconds.
// Full-resolution PNGs go to tests/baseline/out/full/ (git-ignored); baselines/ keeps
// trace.json (state hash chain + samples + event timeline + pixel SHA-256) and a WebP contact sheet.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { BASELINE_DIR, FULL_DIR, build, gitHead, listUnitsIn, parseArgs, readJson, runUnits, srcTreeHash, writeUnit } from './lib.mjs';

function unitRow(t) {
  return t && { finalHash: t.finalHash, checkpoints: t.checkpoints.map((c) => [c.t, c.pixelSha256]), events: t.events.length, frames: t.meta.frames };
}

const args = parseArgs(process.argv.slice(2));
const dir = args.out || BASELINE_DIR;
if (!args.skipBuild) build();
fs.mkdirSync(dir, { recursive: true });
const fullDir = path.join(FULL_DIR, path.basename(dir));
const manifestPath = path.join(dir, 'manifest.json');
const require = createRequire(import.meta.url);

let done = 0;
const t0 = Date.now();
const skip = args.resume ? new Set(listUnitsIn(dir)) : null;
const info = await runUnits({ filter: args.only, shard: args.shard, jobs: args.jobs, dpr: args.dpr, skip, budgetSec: args.budgetSec }, async (res) => {
  if (res.error) {
    console.error(`✗ ${res.unit ?? '?'}: ${res.error}`);
    process.exitCode = 1;
    return;
  }
  const row = writeUnit(res, dir, fullDir);
  // read-modify-write so shards can be recorded one after another
  const m = readJson(manifestPath, { units: {} });
  m.units[res.unit] = row;
  m.units = Object.fromEntries(Object.entries(m.units).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(manifestPath, JSON.stringify(m, null, 1) + '\n');
  done++;
  console.log(`✓ ${res.unit}  frames=${res.meta.frames} events=${res.events.length} hash=${res.finalHash} ${res.wallMs}ms (engine ${res.profileMs.engine} / capture ${res.profileMs.capture})${res.pageErrors.length ? ' pageErrors=' + res.pageErrors.length : ''}`);
});

const m = readJson(manifestPath, { units: {} });
for (const u of listUnitsIn(dir)) if (!m.units[u]) m.units[u] = unitRow(readJson(path.join(dir, u, 'trace.json'), null));
m.units = Object.fromEntries(Object.entries(m.units).filter(([, v]) => v).sort(([a], [b]) => a.localeCompare(b)));
m.recordedFrom = gitHead();
m.recordedAt = new Date().toISOString();
m.chromium = info.browserVersion;
m.playwright = require('playwright/package.json').version;
m.dpr = args.dpr;
m.matrixSize = info.all.length;
m.scenarios = info.scenarios;
const ordered = { recordedFrom: m.recordedFrom, engineSources: srcTreeHash(), recordedAt: m.recordedAt, chromium: m.chromium, playwright: m.playwright, dpr: m.dpr, matrixSize: m.matrixSize, scenarios: m.scenarios, units: m.units };
fs.writeFileSync(manifestPath, JSON.stringify(ordered, null, 1) + '\n');
console.log(`${info.remaining ? `PARTIAL (budget hit, ${info.remaining} left — rerun with --resume) · ` : ''}recorded ${done}/${info.units.length} units in ${((Date.now() - t0) / 1000).toFixed(1)}s → ${path.relative(process.cwd(), dir)}`);
