/**
 * CyborgPet runtime services (P1 · B1): clock, randomness and timers are injected
 * through constructors instead of being read from globals at every call site.
 *
 * - The default implementations forward to the globals *at call time*
 *   (`performance.now()`, `new Date().getHours()`, `Math.random()`, `setTimeout`,
 *   `requestAnimationFrame` …), so behaviour is byte-for-byte unchanged and the
 *   behaviour-baseline harness, which swaps those globals, keeps working untouched.
 * - Tests / a future Node-side Brain pass their own Clock / Rng / Timers.
 * - Time is always milliseconds (`Ms`), matching `notes/p1-interfaces.ts`.
 *
 * Every service object is a class instance on purpose: the baseline state capture
 * (tests/baseline/harness/state.ts) only reflects plain objects, so these fields never
 * enter the per-frame state hash.
 */

export type Ms = number;

/** Monotonic + wall clock. */
export interface Clock {
  /** Monotonic milliseconds (default: `performance.now()`). */
  now(): Ms;
  /** Local wall-clock hour 0–23 (default: `new Date().getHours()`; late-night drowsiness). */
  wallHour(): number;
}

/** Uniform random source in [0, 1) (default: `Math.random()`). */
export interface Rng {
  next(): number;
}

/** One-shot timers + frame callbacks (default: the window globals). */
export interface Timers {
  setTimeout(fn: () => void, ms?: Ms): number;
  clearTimeout(id: number | null | undefined): void;
  requestFrame(cb: FrameRequestCallback): number;
  cancelFrame(id: number): void;
}

/** The bundle a pet object receives; every part optional (missing ⇒ global default). */
export interface PetRuntime {
  clock: Clock;
  rng: Rng;
  timers: Timers;
}
export type PetRuntimeInit = Partial<PetRuntime>;

// ───────────────────────────── global defaults ─────────────────────────────

export class GlobalClock implements Clock {
  now(): Ms {
    return performance.now();
  }
  wallHour(): number {
    return new Date().getHours();
  }
}

export class GlobalRng implements Rng {
  next(): number {
    return Math.random();
  }
}

export class GlobalTimers implements Timers {
  setTimeout(fn: () => void, ms?: Ms): number {
    return globalThis.setTimeout(fn, ms) as unknown as number;
  }
  clearTimeout(id: number | null | undefined): void {
    globalThis.clearTimeout(id ?? undefined);
  }
  requestFrame(cb: FrameRequestCallback): number {
    return globalThis.requestAnimationFrame(cb);
  }
  cancelFrame(id: number): void {
    globalThis.cancelAnimationFrame(id);
  }
}

export const GLOBAL_CLOCK: Clock = new GlobalClock();
export const GLOBAL_RNG: Rng = new GlobalRng();
export const GLOBAL_TIMERS: Timers = new GlobalTimers();

/** Fill in the global defaults for any missing part. */
export function resolveRuntime(init?: PetRuntimeInit | null): PetRuntime {
  return {
    clock: init?.clock ?? GLOBAL_CLOCK,
    rng: init?.rng ?? GLOBAL_RNG,
    timers: init?.timers ?? GLOBAL_TIMERS,
  };
}

/**
 * Base class for objects that read time / randomness / timers.
 *
 * Using a base class (instead of a constructor parameter assigned in the body) makes the
 * services available to *field initialisers* of the subclass (e.g. `lastInputAt =
 * this.clock.now()`), so every initialiser keeps its original evaluation order — which
 * matters for the seeded RNG sequence the baseline replays.
 */
export class PetRuntimeHost {
  protected readonly clock: Clock;
  protected readonly rng: Rng;
  protected readonly timers: Timers;

  constructor(runtime?: PetRuntimeInit | null) {
    const rt = resolveRuntime(runtime);
    this.clock = rt.clock;
    this.rng = rt.rng;
    this.timers = rt.timers;
  }

  /** The same services, to hand down to owned sub-objects (renderer, name tag, trackpad …). */
  protected runtimeParts(): PetRuntime {
    return { clock: this.clock, rng: this.rng, timers: this.timers };
  }
}
