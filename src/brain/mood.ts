/**
 * Mood core — the pet's emotional state machine shared by the 2D Brain and the 3D engine (P1/B5b).
 *
 * One copy of: falling asleep (+ sleep envelope), curious ("laser pointer") trigger/hold, grumpy annoyance
 * (cross), and the idle-vignette scheduler (tilt / ear / slowBlink / look / tail / doze / yawn / stretch /
 * groom / knead). Before B5b each engine had its own copy and they had drifted apart (B5b-x entries in
 * baselines/ACCEPTED_DIFFS.md). The 2D numbers and gates are the reference (拍板 18: 以 2D 为准).
 *
 * Renderer-agnostic: no pixels, no three.js. Side effects leave as v3 immediate intents (`ctx.emit`),
 * applied synchronously where they are emitted (notes/p1-intent-protocol.md §8), so the seeded RNG draw
 * order is the same as when the code was inline.
 *
 * Time base: every duration below is milliseconds (`MOOD_MS`). The 2D Brain runs on its millisecond clock.
 * The 3D engine still runs its brain on `elapsed` seconds and uses `moodTiming('s')` = the same table / 1000
 * (exact: n / 1000 rounds to the same double as the decimal literal). Moving 3D to the ms clock is B5b-6.
 *
 * State: the functions read and write a `MoodState` with the 2D field names. Brain2D *is* one (its own
 * fields, so the 2D legacy state hash is untouched); the 3D engine passes a view onto its own fields.
 */
import type { Rng } from '../pet/runtime';
import type { ImmediateIntent } from './intents';

export type IdleKind = 'tilt' | 'ear' | 'slowBlink' | 'look' | 'tail' | 'doze' | 'yawn' | 'stretch' | 'groom' | 'knead';

export interface IdleActState {
  kind: IdleKind;
  t0: number;
  dur: number;
  side: -1 | 1;
}

/** Brain mood timings, milliseconds (the 2D values). */
export const MOOD_MS = {
  /** Sentinel for "long ago" (curiousUntil reset on turning grumpy). */
  never: -10_000,
  /** First Zzz particle after falling asleep. */
  zzzDelay: 900,
  /** Doze vignette must end this long before the sleep threshold. */
  dozeBeforeSleep: 1500,
  /** Pointer samples kept for the curious speed test. */
  pointerWindow: 220,
  /** Curious hold after a fast cursor sweep. */
  curiousHold: 2200,
  /** No curious within this long after a key. */
  keyQuiet: 900,
  /** Annoyance starts cooling this long after the last poke. */
  pokeCool: 2200,
  /** Grumpy lasts at least this long. */
  crossMinHold: 3200,
  /** Idle fidget: not before this much idle time; long pool after `idlePoolLong`. */
  idleMin: 2600,
  idlePoolLong: 7500,
  /** Gap after a fidget: dur + base + rng · rand (拍板 18 / B5b-1: 2D 4400; 3D had 4200). */
  idleGapBase: 3200,
  idleGapRand: 4400,
  /** Doze / yawn vignette start (idle time): embedded, late night (23–5h), daytime. */
  dozeStart: { embedded: 13_500, lateNight: 16_000, day: 20_500 },
  yawnStart: { embedded: 10_000, lateNight: 11_500, day: 14_500 },
  /** Knead reward window after hearty petting ended. */
  kneadAfterPet: { from: 1200, to: 6000 },
  /** Gap after the special vignettes. */
  kneadGap: 5600,
  dozeGap: 4800,
  yawnGap: 4200,
  /** Vignette durations. */
  dur: {
    tilt: 1900,
    ear: 460,
    slowBlink: 1450,
    look: 2100,
    tail: 1100,
    doze: 3500,
    yawn: 2500,
    stretch: 2700,
    groom: 3400,
    knead: 3800,
  } as Record<IdleKind, number>,
} as const;

export type MoodTiming = {
  never: number;
  zzzDelay: number;
  dozeBeforeSleep: number;
  pointerWindow: number;
  curiousHold: number;
  keyQuiet: number;
  pokeCool: number;
  crossMinHold: number;
  idleMin: number;
  idlePoolLong: number;
  idleGapBase: number;
  idleGapRand: number;
  dozeStart: { embedded: number; lateNight: number; day: number };
  yawnStart: { embedded: number; lateNight: number; day: number };
  kneadAfterPet: { from: number; to: number };
  kneadGap: number;
  dozeGap: number;
  yawnGap: number;
  dur: Record<IdleKind, number>;
};

function scaleTiming(src: MoodTiming, k: number): MoodTiming {
  const s = (v: number) => v / k;
  const s3 = (o: { embedded: number; lateNight: number; day: number }) => ({
    embedded: s(o.embedded),
    lateNight: s(o.lateNight),
    day: s(o.day),
  });
  const dur = {} as Record<IdleKind, number>;
  for (const key of Object.keys(src.dur) as IdleKind[]) dur[key] = s(src.dur[key]);
  return {
    never: s(src.never),
    zzzDelay: s(src.zzzDelay),
    dozeBeforeSleep: s(src.dozeBeforeSleep),
    pointerWindow: s(src.pointerWindow),
    curiousHold: s(src.curiousHold),
    keyQuiet: s(src.keyQuiet),
    pokeCool: s(src.pokeCool),
    crossMinHold: s(src.crossMinHold),
    idleMin: s(src.idleMin),
    idlePoolLong: s(src.idlePoolLong),
    idleGapBase: s(src.idleGapBase),
    idleGapRand: s(src.idleGapRand),
    dozeStart: s3(src.dozeStart),
    yawnStart: s3(src.yawnStart),
    kneadAfterPet: { from: s(src.kneadAfterPet.from), to: s(src.kneadAfterPet.to) },
    kneadGap: s(src.kneadGap),
    dozeGap: s(src.dozeGap),
    yawnGap: s(src.yawnGap),
    dur,
  };
}

const TIMING_MS: MoodTiming = MOOD_MS;
/**
 * 3D (seconds). `never` stays the 3D engine's own sentinel (-100 s): a "long ago" marker, never compared
 * near its value, kept so the 3D state hash does not change for it.
 */
const TIMING_S: MoodTiming = { ...scaleTiming(MOOD_MS, 1000), never: -100 };

export const moodTiming = (unit: 'ms' | 's'): MoodTiming => (unit === 'ms' ? TIMING_MS : TIMING_S);

/** The mood fields (2D names). Brain2D is one; the 3D engine passes a view onto its own fields. */
export interface MoodState {
  asleep: boolean;
  sleepAmount: number;
  isCross: boolean;
  annoy: number;
  lastPokeAt: number;
  crossSince: number;
  crossHuffDir: -1 | 1;
  curiousUntil: number;
  idleAct: IdleActState | null;
  nextIdleActAt: number;
  dozeDoneThisIdle: boolean;
  yawnDoneThisIdle: boolean;
  dozeJoltFired: boolean;
  groomSparkleSpawned: boolean;
  kneadPhase: number;
  lastInputAt: number;
  lastAnyKeyAt: number;
  pointerSamples: Array<{ t: number; dist: number }>;
}

/** Per-step inputs (gates computed earlier in the step) and outlets. */
export interface MoodCtx {
  now: number;
  dt: number;
  T: MoodTiming;
  rng: Rng;
  /** Wall-clock hour (late-night doze/yawn). */
  wallHour(): number;
  isCatMode: boolean;
  privacyMode: boolean;
  embedded: boolean;
  /** Idle time before sleep, in the timing's unit. */
  sleepAfter: number;
  scruffWanted: boolean;
  peekWanted: boolean;
  dizzyActive: boolean;
  boopActive: boolean;
  chinActive: boolean;
  treatActive: boolean;
  /** Treat prop is being tracked / approached (keeps curious eyes). */
  treatTracking: boolean;
  /** Petting energy high enough to block sleep / fidgets (2D petEnergy ≥ 0.15). */
  petBlocks: boolean;
  trackpadTouching: boolean;
  /** Fresh key-downs in the last 950 ms (TypingMeter / Brain2D recentKeyTimes). */
  recentKeyCount: number;
  /** Cursor on the right half (grumpy huff faces away from it). */
  cursorOnRight: boolean;
  /** Apply one immediate intent now. */
  emit(intent: ImmediateIntent): void;
  /** Add annoyance (engine's pokeAnnoy). */
  pokeAnnoy(amount: number): void;
  /** Hearty petting just ended inside the knead window → consume it (returns true once). */
  takeHeartyKnead(): boolean;
}

const LONG_VIGNETTES: readonly IdleKind[] = ['doze', 'yawn', 'stretch', 'groom', 'knead'];

/** Fall asleep after `sleepAfter` idle unless something blocks it; follow the sleep envelope. */
export function stepSleep(s: MoodState, c: MoodCtx): void {
  const idle = c.now - s.lastInputAt;
  const blockingSleep =
    c.scruffWanted ||
    c.dizzyActive ||
    c.peekWanted ||
    c.boopActive ||
    c.chinActive ||
    c.treatActive ||
    c.petBlocks ||
    c.trackpadTouching ||
    (s.idleAct !== null && LONG_VIGNETTES.includes(s.idleAct.kind));
  if (c.isCatMode && !c.privacyMode && !s.asleep && !blockingSleep && idle > c.sleepAfter) {
    s.asleep = true;
    s.isCross = false;
    s.idleAct = null;
    c.emit({ type: 'zzzAt', at: c.now + c.T.zzzDelay });
  }
  // 拍板 18 / B5b-5: 2D gate (3D also required "not dizzy").
  const wantSleep = c.isCatMode && s.asleep && !c.privacyMode && !c.scruffWanted ? 1 : 0;
  s.sleepAmount += (wantSleep - s.sleepAmount) * (1 - Math.exp(-(wantSleep ? 1.5 : 6.5) * c.dt));
  if (s.sleepAmount < 0.002 && !wantSleep) s.sleepAmount = 0;
}

/**
 * Fast pointer speed over the last 220 ms triggers curious; returns whether curious is on this frame.
 * Never while grumpy, scruffed, booped, scratching the chin or right after typing.
 */
export function stepCurious(s: MoodState, c: MoodCtx): boolean {
  const samples = s.pointerSamples;
  while (samples.length > 0 && c.now - samples[0].t > c.T.pointerWindow) {
    samples.shift();
  }
  const pointerSpeed = samples.reduce((acc, p) => acc + p.dist, 0) / 0.22;
  // 拍板 18 / B5b-2: 2D gates (3D also required "not dizzy" for trigger and hold).
  const canTriggerCurious =
    c.isCatMode &&
    !s.asleep &&
    !c.privacyMode &&
    !s.isCross &&
    !c.scruffWanted &&
    !c.boopActive &&
    !c.chinActive &&
    c.now - s.lastAnyKeyAt > c.T.keyQuiet;
  if (canTriggerCurious && samples.length >= 4 && pointerSpeed > 0.92) {
    s.curiousUntil = Math.max(s.curiousUntil, c.now + c.T.curiousHold);
  }
  return (
    c.isCatMode &&
    !s.asleep &&
    !c.privacyMode &&
    !s.isCross &&
    !c.scruffWanted &&
    !c.boopActive &&
    (c.now < s.curiousUntil || c.treatActive && c.treatTracking)
  );
}

/**
 * Annoyance from sustained furious typing (> 8.5 keys/s over 950 ms); grumpy at 0.62, calm again below
 * 0.26 after at least 3.2 s. Moving the mouse never cancels grumpy mode.
 */
export function stepCross(s: MoodState, c: MoodCtx): void {
  if (c.isCatMode && !c.privacyMode && !s.asleep && !c.scruffWanted) {
    // 拍板 18 / B5b-9: 2D typing rate (keys in 950 ms / 0.95). 3D counted strokes in the last 1.0 s.
    const cps = c.recentKeyCount / 0.95;
    if (cps > 8.5) {
      c.pokeAnnoy((cps - 8.5) * 0.055 * c.dt);
    } else if (s.isCross && c.now - s.lastAnyKeyAt < c.T.keyQuiet && c.recentKeyCount >= 4) {
      // Keep grumpy mood alive while user continues typing continuously
      s.lastPokeAt = c.now;
    }
    if (c.now - s.lastPokeAt > c.T.pokeCool) {
      s.annoy = Math.max(0, s.annoy - 0.15 * c.dt);
    }
    if (!s.isCross && s.annoy >= 0.62) {
      s.isCross = true;
      s.crossSince = c.now;
      s.crossHuffDir = c.cursorOnRight ? -1 : 1;
      c.emit({ type: 'tailThumpStart' });
      s.curiousUntil = c.T.never;
      s.idleAct = null;
    } else if (s.isCross && s.annoy < 0.26 && c.now - s.crossSince > c.T.crossMinHold) {
      s.isCross = false;
    }
  } else {
    s.isCross = false;
    s.annoy = Math.max(0, s.annoy - 0.35 * c.dt);
  }
}

/** Idle fidgets & feline life vignettes: end the current one, maybe start the next. */
export function stepIdleScheduler(s: MoodState, c: MoodCtx, curiousNow: boolean): void {
  const T = c.T;
  if (s.idleAct && c.now > s.idleAct.t0 + s.idleAct.dur) {
    s.idleAct = null;
  }
  // 拍板 18 / B5b-10: 2D gates (3D also required "not dizzy").
  if (
    c.isCatMode &&
    !s.idleAct &&
    !s.asleep &&
    !c.privacyMode &&
    !c.scruffWanted &&
    !c.peekWanted &&
    !c.boopActive &&
    !c.chinActive &&
    !c.treatActive &&
    !c.petBlocks &&
    !s.isCross &&
    !curiousNow
  ) {
    const idle = c.now - s.lastInputAt;
    const hour = c.wallHour();
    const isLateNight = hour >= 23 || hour < 5;
    const dozeStart = c.embedded ? T.dozeStart.embedded : isLateNight ? T.dozeStart.lateNight : T.dozeStart.day;
    const yawnStart = c.embedded ? T.yawnStart.embedded : isLateNight ? T.yawnStart.lateNight : T.yawnStart.day;

    if (c.takeHeartyKnead()) {
      s.idleAct = { kind: 'knead', t0: c.now, dur: T.dur.knead, side: 1 };
      s.kneadPhase = 0;
      s.nextIdleActAt = c.now + T.kneadGap;
      c.emit({ type: 'pace', level: 'ambient', at: c.now });
    } else if (!s.dozeDoneThisIdle && idle > dozeStart && idle < c.sleepAfter - T.dozeBeforeSleep) {
      s.dozeDoneThisIdle = true;
      s.dozeJoltFired = false;
      s.idleAct = { kind: 'doze', t0: c.now, dur: T.dur.doze, side: c.rng.next() < 0.5 ? -1 : 1 };
      s.nextIdleActAt = c.now + T.dozeGap;
      c.emit({ type: 'pace', level: 'ambient', at: c.now });
    } else if (!s.yawnDoneThisIdle && idle > yawnStart && idle < dozeStart) {
      s.yawnDoneThisIdle = true;
      s.idleAct = { kind: 'yawn', t0: c.now, dur: T.dur.yawn, side: c.rng.next() < 0.5 ? -1 : 1 };
      s.nextIdleActAt = c.now + T.yawnGap;
      c.emit({ type: 'pace', level: 'ambient', at: c.now });
    } else if (c.now >= s.nextIdleActAt && idle > T.idleMin) {
      const pool: IdleKind[] =
        idle > T.idlePoolLong
          ? ['tilt', 'ear', 'slowBlink', 'look', 'tail', 'groom', 'groom', 'stretch', 'knead', 'yawn']
          : ['tilt', 'tilt', 'ear', 'slowBlink', 'look', 'tail'];
      const kind = pool[Math.floor(c.rng.next() * pool.length)];
      s.dozeJoltFired = false;
      s.groomSparkleSpawned = false;
      s.kneadPhase = 0;
      s.idleAct = {
        kind,
        t0: c.now,
        dur: T.dur[kind],
        side: c.rng.next() < 0.5 ? -1 : 1,
      };
      s.nextIdleActAt = c.now + T.dur[kind] + T.idleGapBase + c.rng.next() * T.idleGapRand;
      c.emit({ type: 'pace', level: 'ambient', at: c.now });
    }
  }
}
