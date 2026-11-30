/**
 * TypingMeter — the 2D Brain's typing-rhythm bookkeeping (recentKeyTimes + typingEnergy), as a
 * small reusable unit so the 3D engine can feed the shared 2D tail rule (limbs2d.shouldUseTailForKey)
 * with the very same inputs (P1 / B5, 拍板 6).
 *
 * Same numbers as Brain2D: keys older than 950 ms drop out at the start of each step, at most 26 are
 * kept, energy target = min(1, count / 7) followed at rate 9/s. Times are milliseconds.
 *
 * It is a class instance on purpose: the baseline harness hashes plain fields only, so this state is
 * not part of the 3D per-frame state hash (its effect on tail choice is). After the 3D baseline is
 * re-recorded (排长 approval) it can be added to the hash.
 */
export class TypingMeter {
  readonly recentKeyTimes: number[] = [];
  lastAnyKeyAt = -10000;
  typingEnergy = 0;

  /** A fresh (non-repeat) key-down. Returns the previous lastAnyKeyAt (what the tail rule reads). */
  onKey(now: number): number {
    const prev = this.lastAnyKeyAt;
    this.lastAnyKeyAt = now;
    this.recentKeyTimes.push(now);
    if (this.recentKeyTimes.length > 26) this.recentKeyTimes.shift();
    return prev;
  }

  step(dt: number, now: number): void {
    while (this.recentKeyTimes.length > 0 && now - this.recentKeyTimes[0] > 950) {
      this.recentKeyTimes.shift();
    }
    const target = Math.min(1, this.recentKeyTimes.length / 7);
    this.typingEnergy += (target - this.typingEnergy) * (1 - Math.exp(-9 * dt));
  }
}
