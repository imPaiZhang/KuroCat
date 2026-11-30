/**
 * Determinism shim for the behaviour baseline (P1 · B0).
 *
 * MUST be the very first module evaluated by the harness entry: it replaces every
 * nondeterministic global the engines read (performance.now / Date / Math.random /
 * setTimeout / requestAnimationFrame …) BEFORE any engine module (or its field
 * initialisers, e.g. dafeiyuRenderer `nextBlinkAt = performance.now() + Math.random()…`)
 * is evaluated. Nothing in src/ is modified.
 *
 * The unit (mode / skin / scenario) is read from the URL so the seed and the wall-clock
 * time (afternoon vs. 01:00 night) are fixed before the engines load.
 */

const params = new URLSearchParams(location.search);

/** Fixed wall clock: 2026-01-05 14:00 Asia/Shanghai (afternoon, no late-night drowsiness). */
export const FIXED_DAY_MS = Date.parse('2026-01-05T14:00:00+08:00');
/** Night variant: 2026-01-05 01:00 Asia/Shanghai (late-night early-drowsiness branch). */
export const FIXED_NIGHT_MS = Date.parse('2026-01-05T01:00:00+08:00');

export const wallStartMs = params.get('clock') === 'night' ? FIXED_NIGHT_MS : FIXED_DAY_MS;

// performance.now() starts at a non-zero, fixed origin so "-10000" sentinels in the engines
// behave exactly like a freshly started app that has been open for a little while.
const PERF_ORIGIN_MS = 1000;
let fakeNow = PERF_ORIGIN_MS;

export function nowMs(): number {
  return fakeNow;
}

// ---- performance.now ---------------------------------------------------------------
/** Real clock, for harness profiling only (never fed to the engines). */
export const realPerfNow: () => number = performance.now.bind(performance);
const perfNow = () => fakeNow;
try {
  Object.defineProperty(performance, 'now', { value: perfNow, configurable: true, writable: true });
} catch {
  (performance as any).now = perfNow;
}

// ---- Date --------------------------------------------------------------------------
const RealDate = Date;
const fakeDateNow = () => Math.floor(wallStartMs + (fakeNow - PERF_ORIGIN_MS));
class FakeDate extends RealDate {
  constructor(...args: any[]) {
    if (args.length === 0) super(fakeDateNow());
    else super(...(args as [any]));
  }
  static now(): number {
    return fakeDateNow();
  }
}
(globalThis as any).Date = FakeDate;

// ---- Math.random (mulberry32, seeded per unit) --------------------------------------
function hashSeed(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
let rngState = hashSeed(params.get('seed') || 'cyborgpet-baseline');
let rngCalls = 0;
Math.random = () => {
  rngCalls++;
  rngState |= 0;
  rngState = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export function rngCallCount(): number {
  return rngCalls;
}

// ---- Timers ------------------------------------------------------------------------
interface FakeTimer {
  id: number;
  at: number;
  seq: number;
  fn: (...a: any[]) => void;
  args: any[];
  interval: number | null;
}
let nextTimerId = 1;
let timerSeq = 0;
const timers = new Map<number, FakeTimer>();
let timerFires = 0;

const fakeSetTimeout = (fn: any, ms?: number, ...args: any[]): number => {
  const id = nextTimerId++;
  if (typeof fn !== 'function') return id; // string handlers are never used by the engines
  const delay = Math.max(0, Number(ms) || 0);
  timers.set(id, { id, at: fakeNow + delay, seq: timerSeq++, fn, args, interval: null });
  return id;
};
const fakeSetInterval = (fn: any, ms?: number, ...args: any[]): number => {
  const id = nextTimerId++;
  if (typeof fn !== 'function') return id;
  const delay = Math.max(1, Number(ms) || 0);
  timers.set(id, { id, at: fakeNow + delay, seq: timerSeq++, fn, args, interval: delay });
  return id;
};
const fakeClear = (id?: number): void => {
  if (typeof id === 'number') timers.delete(id);
};
(globalThis as any).setTimeout = fakeSetTimeout;
(globalThis as any).setInterval = fakeSetInterval;
(globalThis as any).clearTimeout = fakeClear;
(globalThis as any).clearInterval = fakeClear;

// rAF never fires: the harness drives update()/render() itself at a fixed 60 fps.
let nextRafId = 1;
(globalThis as any).requestAnimationFrame = (_cb: FrameRequestCallback): number => nextRafId++;
(globalThis as any).cancelAnimationFrame = (_id: number): void => {};
(globalThis as any).requestIdleCallback = (_cb: any): number => nextRafId++;
(globalThis as any).cancelIdleCallback = (_id: number): void => {};

/** Earliest pending timer due at or before `limit`, ties broken by creation order. */
function nextDue(limit: number): FakeTimer | null {
  let best: FakeTimer | null = null;
  for (const t of timers.values()) {
    if (t.at > limit) continue;
    if (!best || t.at < best.at || (t.at === best.at && t.seq < best.seq)) best = t;
  }
  return best;
}

/** Due time of the earliest pending timer (ties: creation order), or null. */
export function peekNextTimerAt(): number | null {
  const t = nextDue(Infinity);
  return t ? t.at : null;
}

/** Fire the earliest pending timer with the clock set to its due time. */
export function fireNextTimer(): void {
  const t = nextDue(Infinity);
  if (!t) return;
  if (t.at > fakeNow) fakeNow = t.at;
  if (t.interval !== null) {
    t.at += t.interval;
    t.seq = timerSeq++;
  } else {
    timers.delete(t.id);
  }
  timerFires++;
  t.fn(...t.args);
}

/** Move the clock forward (never backwards). */
export function setNow(ms: number): void {
  if (ms > fakeNow) fakeNow = ms;
}

export function timerStats(): { pending: number; fired: number } {
  return { pending: timers.size, fired: timerFires };
}

export const PERF_ORIGIN = PERF_ORIGIN_MS;
(window as any).__baselineBoot = { wallStartMs, PERF_ORIGIN_MS };
