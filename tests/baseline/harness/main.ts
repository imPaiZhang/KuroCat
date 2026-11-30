// boot MUST be the first import: it fakes the clock / RNG / timers before any engine module loads.
import { realPerfNow, nowMs, setNow, peekNextTimerAt, fireNextTimer, rngCallCount, timerStats, wallStartMs } from './boot';
import { catAudio } from '../../../src/audio';
import { KuroCatEngine } from '../../../src/catEngine';
import { KuroCatEngine3D } from '../../../src/catEngine3d';
import { AgentCompanionController } from '../../../src/agentCompanion';
import { applyPetInteraction } from '../../../src/petInteraction';
import { PetHost2D, PetHost3D } from '../../../src/pet/host';
import { buildNameTagConfigForCat } from '../../../src/catNameTag';
import { DEFAULT_TAIL_KEY_IDS } from '../../../src/tailKeyTypes';
import type { CatSkinConfig } from '../../../src/catSkins';
import { BUILTIN_WEB_CATS } from '../../../website/src/builtinCats';
import { SCENARIOS, scenarioById, type Scenario, type Step } from './scenarios';
import { captureState, discreteFields, fnv1a64, readPath, type LegacyView } from './state';
import { LEGACY_KEYS_2D, LEGACY_KEYS_3D, RETIRED_KEYS_3D } from './legacyKeys';

export const HARNESS_VERSION = 2;

// ---------------------------------------------------------------------------------------
// Unit matrix
// ---------------------------------------------------------------------------------------
export const SKINS_2D = ['black', 'ragdoll', 'orange-tabby', 'dafeiyu'] as const;
export const SKINS_3D = ['black', 'ragdoll', 'orange-tabby'] as const;

function listUnits(): string[] {
  const units: string[] = [];
  for (const s of SCENARIOS) {
    const modes = s.modes ?? ['2d', '3d'];
    if (modes.includes('2d')) for (const k of SKINS_2D) units.push(`2d/${k}/${s.id}`);
    if (modes.includes('3d')) for (const k of SKINS_3D) units.push(`3d/${k}/${s.id}`);
  }
  return units;
}

const STAGE: Record<string, [number, number]> = {
  '65': [420, 440],
  '98': [480, 450],
  '108': [540, 456],
  macbook: [420, 440],
};

const FRAME_MS = 1000 / 60;
const SAMPLE_EVERY = 6; // 10 Hz curated samples + hash checkpoints

const SAMPLE_2D = [
  'asleep', 'sleepAmount', 'isCross', 'crossAmount', 'curiousAmount', 'annoy', 'petEnergy', 'squintAmount',
  'chinAmount', 'chinScratchEnergy', 'boopAmount', 'dizzyAmount', 'scruffAmount', 'peekAmount', 'privacyClose',
  'typingEnergy', 'idleAct.kind', 'yawnAmount', 'stretchAmount', 'groomAmount', 'kneadAmount', 'dozeLidClose',
  'tailGlanceAmount', 'tailYowlAmount', 'leftPaw.mode', 'leftPaw.pos', 'rightPaw.mode', 'rightPaw.pos',
  'catTail.active', 'catTail.tip', 'heldKeys', 'treatPhase', 'headphonesOn', 'deskHopY',
];
const SAMPLE_3D = [
  'asleep', 'sleepAmt', 'isCross', 'sCross.x', 'sCurious.x', 'annoy', 'petting', 'squintAmt', 'chinAmt', 'boopAmt',
  'dizzyAmt', 'scruffAmt', 'peekAmt', 'privacyClose', 'idleAct.kind', 'yawnAmt', 'stretchAmt', 'groomAmt', 'kneadAmt',
  'dozeLidClose', 'tailGlanceAmt', 'tailYowlAmt', 'paws.L.keyId', 'paws.L.down', 'paws.L.pos', 'paws.R.keyId',
  'paws.R.down', 'paws.R.pos', 'tailTap.keyId', 'tailTap.down', 'treatPhase', 'headsetOn',
];

// ---------------------------------------------------------------------------------------
// Event log
// ---------------------------------------------------------------------------------------
type Ev = { f: number; t: number; k: string; v?: any };
const events: Ev[] = [];
let curFrame = 0;
let scenarioStart = 0;
const relT = () => Math.round((nowMs() - scenarioStart) * 1000) / 1000;
function logEv(k: string, v?: any) {
  events.push(v === undefined ? { f: curFrame, t: relT(), k } : { f: curFrame, t: relT(), k, v });
}

function sanitizeArgs(args: any[]): any[] {
  return args.map((a) => (typeof a === 'function' ? '<fn>' : a));
}

/** Replace every catAudio method with a recorder (no real Web Audio, no async decode). */
function stubAudio(): void {
  const proto = Object.getPrototypeOf(catAudio);
  for (const name of Object.getOwnPropertyNames(proto)) {
    if (name === 'constructor') continue;
    const desc = Object.getOwnPropertyDescriptor(proto, name);
    if (!desc || typeof desc.value !== 'function') continue;
    (catAudio as any)[name] = (...args: any[]) => {
      if (name === 'setPurrIntensity') {
        // continuous; only log changes
        const key = `${Number(args[0]).toFixed(3)}|${args[1] ?? 'normal'}`;
        if (key === lastPurr) return undefined;
        lastPurr = key;
      }
      logEv(`audio.${name}`, sanitizeArgs(args));
      // Deterministic stand-in for "yowl buffer already decoded": fire the start callback synchronously.
      for (const a of args) if (typeof a === 'function') a();
      return undefined;
    };
  }
}
let lastPurr = '';

// ---------------------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------------------
interface UnitResult {
  unit: string;
  meta: Record<string, any>;
  hashes: string[];
  finalHash: string;
  samples: any[];
  events: Ev[];
  checkpoints: Array<{ t: number; frame: number; png: string }>;
  sheet: string;
  stateKeys: number;
  profileMs: { engine: number; capture: number };
}

function skinFor(id: string): CatSkinConfig {
  const s = BUILTIN_WEB_CATS.find((c) => c.id === id);
  if (!s) throw new Error(`unknown skin ${id}`);
  return s;
}

async function waitImages(imgs: HTMLImageElement[]): Promise<void> {
  await Promise.all(
    imgs.map((img) =>
      img.complete && img.naturalWidth > 0
        ? Promise.resolve()
        : img.decode().catch(() => new Promise<void>((res) => img.addEventListener('load', () => res(), { once: true }))),
    ),
  );
}

const THUMB_W = 140;
function thumbCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const w = THUMB_W;
  const h = Math.round((src.height / src.width) * w);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5a6070';
  g.fillRect(0, 0, w, h);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, w, h);
  return c;
}

/** One contact sheet per unit (WebP, for human review only; never compared). */
function contactSheet(items: Array<{ t: number; c: HTMLCanvasElement }>): string {
  if (!items.length) return '';
  const cols = Math.min(6, items.length);
  const rows = Math.ceil(items.length / cols);
  const cw = items[0].c.width;
  const ch = items[0].c.height + 16;
  const sheet = document.createElement('canvas');
  sheet.width = cols * cw;
  sheet.height = rows * ch;
  const g = sheet.getContext('2d')!;
  g.fillStyle = '#2b2f38';
  g.fillRect(0, 0, sheet.width, sheet.height);
  g.font = '11px sans-serif';
  g.fillStyle = '#e8e8e8';
  items.forEach((it, i) => {
    const x = (i % cols) * cw;
    const y = Math.floor(i / cols) * ch;
    g.drawImage(it.c, x, y + 16);
    g.fillText(`${(it.t / 1000).toFixed(2)}s`, x + 4, y + 12);
  });
  return sheet.toDataURL('image/webp', 0.82);
}

function round6(v: any): any {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : String(v);
  if (Array.isArray(v)) return v.map(round6);
  if (v && typeof v === 'object') {
    const o: Record<string, any> = {};
    for (const [k, x] of Object.entries(v)) o[k] = round6(x);
    return o;
  }
  return v;
}

async function runUnit(unit: string): Promise<UnitResult> {
  const [mode, skinId, scenarioId] = unit.split('/');
  const sc = scenarioById(scenarioId);
  if (!sc) throw new Error(`unknown scenario ${scenarioId}`);
  if (mode !== '2d' && mode !== '3d') throw new Error(`bad mode ${mode}`);
  const is3d = mode === '3d';
  const layout = sc.layout ?? '65';
  const orient = sc.orientation ?? 'cat';
  const [W, H] = STAGE[layout];

  const stage = document.getElementById('pet-stage') as HTMLDivElement;
  stage.style.width = `${W}px`;
  stage.style.height = `${H}px`;
  const canvas = document.createElement('canvas');
  canvas.id = is3d ? 'pet-canvas-3d' : 'pet-canvas';
  stage.appendChild(canvas);
  const bubbleEl = document.getElementById('agent-bubble') as HTMLDivElement;

  stubAudio();
  await document.fonts.ready;

  const skin = skinFor(skinId);
  // Raw engine: frame driving (private update/render) + state capture only.
  // Every public call a real entry point makes goes through the PetHost Facade (P1 · B2).
  let engine: any;
  let host: any;
  if (!is3d) {
    // Embedded scenarios (P1/B5r) pass the option; every other unit keeps the exact original call.
    engine = sc.embedded ? new KuroCatEngine(canvas, { embedded: true }) : new KuroCatEngine(canvas);
    host = new PetHost2D(engine);
    host.setCatAppearance(skin.id, skin);
    if (skin.id === 'dafeiyu') {
      const sprites = engine.dafeiyu.ensureSprites();
      await waitImages(Object.values(sprites));
    }
  } else {
    engine = new KuroCatEngine3D(canvas, { embedded: sc.embedded === true });
    host = new PetHost3D(engine);
    host.showKeyBubbles = true;
    host.setRenderStyle('3d');
    host.setCatSkin(skin);
    host.setCollar('none');
  }
  host.setHeadphones(false);
  host.setNameTag(
    buildNameTagConfigForCat({
      catId: skin.id,
      customCatName: skin.name,
      builtin: skin.builtin !== false,
      collarColor: 'none',
      catNameTags: undefined,
      locale: 'zh-CN',
    }),
  );
  host.setTabletActive(false);
  host.setGamepadActive(false);
  host.setGameActive(false);
  host.setTrackpad(false);
  host.onTrackpad([]);
  host.setKeyboardConfig(layout, orient, false);
  host.setTailKeyConfig('smart', [...DEFAULT_TAIL_KEY_IDS]);
  host.setPrivacyMode(false);
  host.setEyeGazeMode('screen');
  host.setFpsCap(0);
  host.resize();

  host.onInteractionSync = (ev: any) => logEv('cb.interactionSync', ev);
  host.onTreatUpdate = (st: any) => logEv('cb.treatUpdate', { phase: st?.phase, fed: st?.fedCount, active: st?.active });
  host.onDeepSleep = () => logEv('cb.deepSleep');

  const agent = new AgentCompanionController({
    bubbleEl,
    getTarget: () => host,
    allowSound: () => true,
  });

  // -------- frame loop --------
  scenarioStart = nowMs();
  const steps: Step[] = sc.steps.slice();
  let stepIdx = 0;
  const totalFrames = Math.ceil(sc.durationMs / FRAME_MS);
  const cps = sc.checkpoints.slice().sort((a, b) => a - b);
  let cpIdx = 0;
  const sampleFields = is3d ? SAMPLE_3D : SAMPLE_2D;
  // P1/B3+: 2D state split into engine + Scene2D (B3) + Brain2D (B4a); hash the original engine field layout.
  // P1/B5: 3D uses a legacy view too (same key order as B4c), so 3D brain fields retired by 拍板 9 keep their slot.
  const legacyView: LegacyView = is3d
    ? { keys: LEGACY_KEYS_3D, parts: [], retired: RETIRED_KEYS_3D }
    : { keys: LEGACY_KEYS_2D, parts: [engine.scene2d, engine.brain] };
  // Sample columns use legacy paths too ('asleep', 'idleAct.kind' …): resolve the root object the same way.
  const sampleRoot = (p: string): any => {
    const k = p.split('.')[0];
    if (Object.prototype.hasOwnProperty.call(engine, k)) return engine;
    const part = legacyView.parts.find((o) => o != null && Object.prototype.hasOwnProperty.call(o, k));
    if (part) return part;
    if (legacyView.retired && Object.prototype.hasOwnProperty.call(legacyView.retired, k)) return legacyView.retired;
    return engine;
  };

  const hashes: string[] = [];
  const samples: any[] = [];
  const checkpoints: UnitResult['checkpoints'] = [];
  let chain = '0000000000000000';
  let prevDiscrete = new Map<string, any>();
  let prevBubble = '';
  let prevSummary = '';
  let stateKeys = 0;
  const prof = { engine: 0, capture: 0 };
  const prevSample: Record<string, string> = {};
  const thumbs: Array<{ t: number; c: HTMLCanvasElement }> = [];

  const rectFor = () => canvas.getBoundingClientRect();
  const zonePoint = (zone: string, dx = 0, dy = 0): { relX: number; relY: number } | null => {
    const r = rectFor();
    if (!is3d) {
      const z = engine.getCatHitZonesLogical()[zone];
      if (!z) return null;
      const css = engine.logicalToCssPoint(z.x + dx, z.y + dy);
      if (!css) return null;
      return { relX: css.x / r.width, relY: css.y / r.height };
    }
    const m = engine.getHitZoneScreenMarkers().find((q: any) => q.zone === zone);
    if (!m) return null;
    return { relX: (m.x + dx) / r.width, relY: (m.y + dy) / r.height };
  };

  const applyStep = (s: Step) => {
    const has = (m: string) => typeof host[m] === 'function';
    switch (s.op) {
      case 'kd':
        host.onKeyDown(s.vk, Boolean(s.repeat));
        agent.notifyRealUserInput();
        break;
      case 'ku':
        host.onKeyUp(s.vk);
        break;
      case 'mm':
        host.onGlobalMouseMove(s.nx, s.ny);
        agent.notifyRealUserInput();
        break;
      case 'md':
        host.onMouseDown(s.button);
        agent.notifyRealUserInput();
        break;
      case 'mu':
        host.onMouseUp(s.button);
        break;
      case 'wheel':
        host.onMouseWheel(s.delta);
        break;
      case 'cursor':
        host.onWindowCursor(s.relX, s.relY, s.over);
        break;
      case 'cursorZone': {
        const p = zonePoint(s.zone, s.dx, s.dy);
        if (p) host.onWindowCursor(p.relX, p.relY, true);
        else logEv('harness.skip', { op: 'cursorZone', zone: s.zone });
        break;
      }
      case 'call':
        if (has(s.m)) host[s.m](...(s.args ?? []));
        else logEv('harness.skip', { op: 'call', m: s.m });
        break;
      case 'trigger':
        if (has(s.m)) {
          // Facade unit is ms for both engines; PetHost3D converts to seconds.
          if (s.durMs === undefined) host[s.m]();
          else host[s.m](s.durMs);
        } else logEv('harness.skip', { op: 'trigger', m: s.m });
        break;
      case 'set':
        host[s.field] = s.value;
        break;
      case 'agent':
        agent.handleEvent(s.ev as any);
        break;
      case 'pet':
        applyPetInteraction(host, s.ev as any);
        break;
      case 'probe':
        if (has(s.m)) logEv(`probe.${s.m}`, host[s.m]());
        else logEv('harness.skip', { op: 'probe', m: s.m });
        break;
    }
  };

  for (let f = 1; f <= totalFrames; f++) {
    curFrame = f;
    const target = scenarioStart + f * FRAME_MS;
    // Merge scripted inputs and pending timers chronologically (inputs win ties).
    for (;;) {
      const nextStep = stepIdx < steps.length ? scenarioStart + steps[stepIdx].t : Infinity;
      const nextTimer = peekNextTimerAt() ?? Infinity;
      const next = Math.min(nextStep, nextTimer);
      if (next > target) break;
      if (nextStep <= nextTimer) {
        setNow(nextStep);
        const s = steps[stepIdx++];
        logEv(`in.${s.op}`, compactStep(s));
        applyStep(s);
      } else {
        fireNextTimer();
      }
    }
    setNow(target);

    const pa = realPerfNow();
    let tier: string | undefined;
    if (!is3d) {
      tier = engine.computePacingTier(target);
      engine.update(FRAME_MS / 1000, target);
      engine.render();
    } else {
      engine.update(FRAME_MS / 1000);
      // WebGL draws are only needed for screenshots. On other frames apply exactly the scene-graph
      // side effects WebGLRenderer.render() has (three r187 WebGLRenderer.js:1667/1671), so the
      // engine state stays identical to a rendered frame while SwiftShader stays off the hot path.
      const wantShot = f === 1 || (cpIdx < cps.length && cps[cpIdx] <= f * FRAME_MS);
      if (wantShot) {
        engine.renderer.render(engine.scene, engine.camera);
      } else {
        if (engine.scene.matrixWorldAutoUpdate === true) engine.scene.updateMatrixWorld();
        if (engine.camera.parent === null && engine.camera.matrixWorldAutoUpdate === true) engine.camera.updateMatrixWorld();
      }
    }

    const pb = realPerfNow();
    prof.engine += pb - pa;
    // ---- state capture ----
    const summary = engine.getStateSummary();
    const bubbleText = Array.from(bubbleEl.children)
      .map((c) => `${(c as HTMLElement).className}|${(c as HTMLElement).textContent}`)
      .join(' / ') + (bubbleEl.classList.contains('hidden') ? ' [hidden]' : '');
    const state = captureState(engine, {
      __summary: summary,
      __peek: engine.getPeekEdge(),
      __treat: engine.getTreatStatus(),
      __agent: { status: agent.getStatus(), sessions: agent.getActiveSessionCount(), bubble: bubbleText },
      __tier: tier ?? null,
    }, legacyView);
    const json = JSON.stringify(state);
    if (f === 1) stateKeys = Object.keys(state).length;
    chain = fnv1a64(json, chain);

    // discrete transitions → event timeline
    const disc = discreteFields(state);
    for (const [k, v] of disc) {
      if (k.startsWith('__agent.bubble')) continue;
      const pv = prevDiscrete.get(k);
      if (f > 1 && pv !== v) logEv(`state.${k}`, [pv ?? null, v]);
    }
    for (const k of prevDiscrete.keys()) if (!disc.has(k)) logEv(`state.${k}`, [prevDiscrete.get(k), '<gone>']);
    prevDiscrete = disc;
    if (bubbleText !== prevBubble) {
      logEv('agent.bubble', bubbleText);
      prevBubble = bubbleText;
    }
    const sj = JSON.stringify(summary);
    if (sj !== prevSummary) {
      logEv('summary', summary);
      prevSummary = sj;
    }

    if (f % SAMPLE_EVERY === 0 || f === totalFrames) {
      hashes.push(chain);
      // Sparse 10 Hz sample row: only columns that changed since the previous row, numbers
      // rounded to 1e-6 (bit-exactness is enforced by the full-precision hash chain instead).
      const full: Record<string, any> = {};
      for (const p of sampleFields) {
        const v = readPath(sampleRoot(p), p);
        if (v !== undefined) full[p] = round6(v);
      }
      full.mood = summary.mood;
      full.activeIdle = summary.activeIdle;
      if (tier) full.tier = tier;
      const row: Record<string, any> = { f, t: Math.round(f * FRAME_MS * 1000) / 1000 };
      for (const [k, v] of Object.entries(full)) {
        const js = JSON.stringify(v);
        if (prevSample[k] !== js) {
          row[k] = v;
          prevSample[k] = js;
        }
      }
      samples.push(row);
    }

    prof.capture += realPerfNow() - pb;
    while (cpIdx < cps.length && cps[cpIdx] <= f * FRAME_MS) {
      checkpoints.push({ t: cps[cpIdx], frame: f, png: canvas.toDataURL('image/png') });
      thumbs.push({ t: cps[cpIdx], c: thumbCanvas(canvas) });
      cpIdx++;
    }
  }

  return {
    unit,
    meta: {
      harnessVersion: HARNESS_VERSION,
      mode,
      skin: skinId,
      scenario: sc.id,
      title: sc.title,
      covers: sc.covers,
      layout,
      orientation: orient,
      stage: [W, H],
      dpr: window.devicePixelRatio,
      canvas: [canvas.width, canvas.height],
      frames: totalFrames,
      frameMs: FRAME_MS,
      wallClockStart: new Date(wallStartMs).toISOString(),
      clock: sc.clock ?? 'day',
      rngCalls: rngCallCount(),
      timers: timerStats(),
      userAgent: navigator.userAgent,
      webgl: is3d ? glInfo(engine) : null,
      fonts: fontFingerprint(),
    },
    profileMs: { engine: Math.round(prof.engine), capture: Math.round(prof.capture) },
    hashes,
    finalHash: chain,
    samples,
    events,
    checkpoints,
    sheet: contactSheet(thumbs),
    stateKeys,
  };
}

/** Environment fingerprint: text metrics of the glyph runs the engines draw (CJK, emoji, Latin). */
function fontFingerprint(): string {
  const c = document.createElement('canvas').getContext('2d')!;
  const probes: Array<[string, string]> = [
    ['bold 34px "Segoe UI", "PingFang SC", sans-serif', '🔒 密码防偷窥 · 已隐藏按键'],
    ['700 20px "Segoe UI", system-ui, sans-serif', 'Kuro 小黑 朵朵 Esc ⌘⌥⌃'],
    ['12px sans-serif', 'The quick brown fox 0123456789'],
  ];
  return fnv1a64(probes.map(([font, text]) => {
    c.font = font;
    const m = c.measureText(text);
    return `${m.width.toFixed(3)}|${m.actualBoundingBoxAscent.toFixed(3)}|${m.actualBoundingBoxDescent.toFixed(3)}`;
  }).join(';'));
}

function glInfo(engine: any): string | null {
  try {
    const gl = engine.renderer.getContext();
    const d = gl.getExtension('WEBGL_debug_renderer_info');
    return d ? String(gl.getParameter(d.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
  } catch {
    return null;
  }
}

function compactStep(s: Step): any {
  const { t: _t, op: _op, ...rest } = s as any;
  return rest;
}

// ---------------------------------------------------------------------------------------
(window as any).__listUnits = listUnits;
(window as any).__scenarios = () => SCENARIOS.map((s: Scenario) => ({ id: s.id, title: s.title, covers: s.covers, durationMs: s.durationMs, clock: s.clock ?? 'day', layout: s.layout ?? '65', orientation: s.orientation ?? 'cat' }));
(window as any).__runUnit = async (unit: string) => {
  try {
    return await runUnit(unit);
  } catch (err: any) {
    return { unit, error: String(err?.stack || err) };
  }
};
(window as any).__ready = true;
