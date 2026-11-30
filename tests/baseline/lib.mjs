// Shared Playwright driver for the behaviour baseline (P1 · B0).
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const DIST = path.join(ROOT, 'dist-baseline');
export const BASELINE_DIR = path.join(ROOT, 'baselines');
export const OUT_DIR = path.join(ROOT, 'tests/baseline/out');
/** Full-resolution checkpoint PNGs (never committed). Override with BASELINE_FULL_DIR. */
export const FULL_DIR = process.env.BASELINE_FULL_DIR || path.join(OUT_DIR, 'full');

/** Chromium flags: software WebGL (SwiftShader) so 3D is reproducible without a GPU. */
export const CHROMIUM_ARGS = [
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--disable-gpu-rasterization',
  '--disable-accelerated-2d-canvas',
  '--force-color-profile=srgb',
  '--font-render-hinting=none',
  '--disable-lcd-text',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
];

export function parseArgs(argv) {
  const out = { only: null, shard: null, jobs: 2, skipBuild: false, out: null, dpr: 1, resume: false, budgetSec: 0 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--only') out.only = new RegExp(argv[++i]);
    else if (a === '--shard') {
      const [k, n] = argv[++i].split('/').map(Number);
      out.shard = { k, n };
    } else if (a === '--jobs') out.jobs = Math.max(1, Number(argv[++i]) || 1);
    else if (a === '--skip-build') out.skipBuild = true;
    else if (a === '--out') out.out = path.resolve(argv[++i]);
    else if (a === '--dpr') out.dpr = Number(argv[++i]) || 1;
    else if (a === '--resume') out.resume = true;
    else if (a === '--budget') out.budgetSec = Number(argv[++i]) || 0;
  }
  return out;
}

export function build() {
  execSync('npx vite build --config tests/baseline/vite.config.ts', { cwd: ROOT, stdio: 'inherit' });
}

function serve(dir) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.mp3': 'audio/mpeg', '.map': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = path.join(dir, decodeURIComponent(u.pathname));
    if (!p.startsWith(dir)) return res.writeHead(403).end();
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
    if (!fs.existsSync(p)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(p).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

export function gitHead() {
  try {
    return execSync('git rev-parse HEAD', { cwd: ROOT }).toString().trim();
  } catch {
    return 'unknown';
  }
}

/** Content hash of the engine sources (src/ + website/src/) as tracked by git — independent of harness commits. */
export function srcTreeHash() {
  try {
    const a = execSync('git rev-parse HEAD:src', { cwd: ROOT }).toString().trim();
    const b = execSync('git rev-parse HEAD:website/src', { cwd: ROOT }).toString().trim();
    const dirty = execSync('git status --porcelain -- src website/src', { cwd: ROOT }).toString().trim();
    return `src:${a.slice(0, 12)} website/src:${b.slice(0, 12)}${dirty ? ' +uncommitted' : ''}`;
  } catch {
    return 'unknown';
  }
}

export function pngPixelSha(buf) {
  const png = PNG.sync.read(buf);
  return crypto.createHash('sha256').update(png.data).digest('hex');
}

export function dataUrlToBuf(u) {
  return Buffer.from(u.slice(u.indexOf(',') + 1), 'base64');
}

/**
 * Run units and hand each result to `onResult(result)` as soon as it finishes.
 * Returns { browserVersion, scenarios, units } (units = the full matrix, for reference).
 */
export async function runUnits({ filter, shard, jobs, dpr, skip, budgetSec }, onResult) {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('dist-baseline missing — run npm run baseline:build');
  const server = await serve(DIST);
  const base = `http://127.0.0.1:${server.address().port}/index.html`;
  let browser = await chromium.launch({ args: CHROMIUM_ARGS });
  const browserVersion = browser.version();
  const ensureBrowser = async () => {
    if (!browser.isConnected()) browser = await chromium.launch({ args: CHROMIUM_ARGS });
    return browser;
  };
  try {
    const listCtx = await browser.newContext();
    const lp = await listCtx.newPage();
    await lp.goto(`${base}?list=1`);
    await lp.waitForFunction(() => window.__ready === true);
    const all = await lp.evaluate(() => window.__listUnits());
    const scenarios = await lp.evaluate(() => window.__scenarios());
    await listCtx.close();
    const scMap = new Map(scenarios.map((s) => [s.id, s]));
    let units = all.filter((u) => !filter || filter.test(u));
    if (shard) units = units.filter((_, i) => i % shard.n === shard.k - 1);
    if (skip) units = units.filter((u) => !skip.has(u));
    const deadline = budgetSec > 0 ? Date.now() + budgetSec * 1000 : Infinity;

    const queue = units.slice();
    const STAGE = { '65': [420, 440], '98': [480, 450], '108': [540, 456], macbook: [420, 440] };
    const worker = async () => {
      for (;;) {
        if (Date.now() > deadline) return; // --budget: stop pulling new units, finish cleanly
        const unit = queue.shift();
        if (!unit) return;
        const sc = scMap.get(unit.split('/')[2]);
        const [w, h] = STAGE[sc.layout] || STAGE['65'];
        const consoleErrors = [];
        const qs = new URLSearchParams({ unit, clock: sc.clock || 'day', seed: `cyborgpet-baseline|${unit}` });
        const started = Date.now();
        let res;
        let ctx;
        try {
          ctx = await (await ensureBrowser()).newContext({
            viewport: { width: w, height: h },
            deviceScaleFactor: dpr,
            locale: 'zh-CN',
            timezoneId: 'Asia/Shanghai',
            colorScheme: 'light',
            reducedMotion: 'no-preference',
          });
          const page = await ctx.newPage();
          page.on('pageerror', (e) => consoleErrors.push(String(e)));
          await page.goto(`${base}?${qs}`);
          await page.waitForFunction(() => window.__ready === true);
          res = await page.evaluate((u) => window.__runUnit(u), unit);
        } catch (err) {
          // renderer/browser crash (e.g. OOM on a shared box): report and keep going
          res = { unit, error: `driver: ${String(err?.message || err).split('\n')[0]}` };
        } finally {
          await ctx?.close().catch(() => {});
        }
        res.wallMs = Date.now() - started;
        res.pageErrors = consoleErrors;
        await onResult(res);
      }
    };
    await Promise.all(Array.from({ length: Math.min(jobs, units.length || 1) }, worker));
    return { browserVersion, scenarios, all, units, remaining: queue.length };
  } finally {
    await browser.close();
    server.close();
  }
}

/** Write one unit's artifacts. Returns the summary row for the manifest. */
export function writeUnit(res, dir, fullDir) {
  const unitDir = path.join(dir, res.unit);
  fs.mkdirSync(unitDir, { recursive: true });
  const cps = [];
  for (const cp of res.checkpoints) {
    const name = `t${String(cp.t).padStart(5, '0')}`;
    const full = dataUrlToBuf(cp.png);
    const sha = pngPixelSha(full);
    if (fullDir) {
      const fd = path.join(fullDir, res.unit);
      fs.mkdirSync(fd, { recursive: true });
      fs.writeFileSync(path.join(fd, `${name}.png`), full);
    }
    cps.push({ t: cp.t, frame: cp.frame, pixelSha256: sha });
  }
  if (res.sheet) fs.writeFileSync(path.join(unitDir, 'sheet.webp'), dataUrlToBuf(res.sheet));
  for (const f of fs.readdirSync(unitDir)) if (f.endsWith('.thumb.png')) fs.rmSync(path.join(unitDir, f));
  const trace = {
    unit: res.unit,
    meta: res.meta,
    finalHash: res.finalHash,
    stateKeys: res.stateKeys,
    checkpoints: cps,
    hashes: res.hashes,
    events: res.events,
    samples: res.samples,
  };
  fs.writeFileSync(path.join(unitDir, 'trace.json'), stableTraceJson(trace));
  return { finalHash: res.finalHash, checkpoints: cps.map((c) => [c.t, c.pixelSha256]), events: res.events.length, frames: res.meta.frames };
}

/** One sample / event per line: diffable in git, still valid JSON. */
export function stableTraceJson(trace) {
  const lines = ['{'];
  const keys = Object.keys(trace);
  keys.forEach((k, i) => {
    const v = trace[k];
    const comma = i < keys.length - 1 ? ',' : '';
    if (Array.isArray(v) && (k === 'samples' || k === 'events' || k === 'checkpoints')) {
      lines.push(`  ${JSON.stringify(k)}: [`);
      v.forEach((row, j) => lines.push(`    ${JSON.stringify(row)}${j < v.length - 1 ? ',' : ''}`));
      lines.push(`  ]${comma}`);
    } else {
      lines.push(`  ${JSON.stringify(k)}: ${JSON.stringify(v)}${comma}`);
    }
  });
  lines.push('}');
  return lines.join('\n') + '\n';
}

export function readJson(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
}

/** Units that already have a trace.json under dir (used by --resume and to self-heal the manifest). */
export function listUnitsIn(dir) {
  const out = [];
  for (const mode of ['2d', '3d']) {
    const md = path.join(dir, mode);
    if (!fs.existsSync(md)) continue;
    for (const skin of fs.readdirSync(md))
      for (const sc of fs.readdirSync(path.join(md, skin)))
        if (fs.existsSync(path.join(md, skin, sc, 'trace.json'))) out.push(`${mode}/${skin}/${sc}`);
  }
  return out.sort();
}
