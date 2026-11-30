/**
 * Wag (拍板 11, P1/B5): a new behaviour. The AI-companion / MCP action `wag` was declared but did
 * nothing (agentCompanion.dispatchAction had no case). Now it starts a happy tail wag; a character
 * without a tail falls back to swaying its body (`wagChannel`).
 *
 * The Brain owns *when* and *how much* (a 0..1 envelope); the Avatar owns how it looks.
 * Times are milliseconds. WagState is a class instance on purpose (not part of the baseline hash as
 * a new field; its visual effect is).
 */
export const WAG_DEFAULT_MS = 2400;
/** Wag oscillation rate in rad/s used by the avatars (≈ 2.3 swishes per second). */
export const WAG_RATE = 14.5;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 0..1: 180 ms ease-in, hold, 420 ms ease-out. */
export function wagEnvelope(sinceStartMs: number, durationMs: number): number {
  if (sinceStartMs < 0 || sinceStartMs > durationMs) return 0;
  return smooth(0, 180, sinceStartMs) * (1 - smooth(durationMs - 420, durationMs, sinceStartMs));
}

/** Where the wag goes: the tail, or (no tail) a body sway. */
export function wagChannel(hasTail: boolean): 'tail' | 'body' {
  return hasTail ? 'tail' : 'body';
}

export class WagState {
  startAt = -1e9;
  durationMs = 0;
  amount = 0;
  start(now: number, durationMs: number): void {
    this.startAt = now;
    this.durationMs = Math.max(0, durationMs);
  }
  stop(): void {
    this.durationMs = 0;
    this.amount = 0;
  }
  step(now: number): number {
    this.amount = this.durationMs > 0 ? wagEnvelope(now - this.startAt, this.durationMs) : 0;
    if (this.amount === 0 && now - this.startAt > this.durationMs) this.durationMs = 0;
    return this.amount;
  }
}
