/**
 * PetRub — the 2D pet / chin-scratch recogniser and comfort energies, as a reusable unit so the 3D
 * engine runs the very same algorithm (P1 / B5, 拍板 9: "摸头/挠下巴：2D 算法，3D 只提供命中区").
 *
 * Copied 1:1 from Brain2D (onWindowCursor stroke recogniser, stepInputSafety 2200 ms stroke expiry,
 * chin-energy decay in step(), pet-energy decay in stepComfort(), the hearty-pet → knead bookkeeping).
 * Brain2D keeps its own inline copy for now because its fields are part of the 2D legacy state hash;
 * B7 (Avatar split + re-record) folds Brain2D onto this class.
 *
 * Units: milliseconds and stage pixels (the 2D thresholds — 14 px strokes, 1.5–80 px samples).
 * The Avatar / Scene only answers "which zone is at this point" (`zoneAt`).
 * A class instance on purpose: not part of the 3D baseline hash as new fields (its effect is).
 */
export type RubZone = 'head' | 'chin';

export class PetRub {
  // stroke recogniser
  lastX: number | null = null;
  lastY: number | null = null;
  anchorX: number | null = null;
  anchorY: number | null = null;
  dirX = 0;
  dirY = 0;
  travel = 0;
  reverseTravel = 0;
  strokeCount = 0;
  lastMoveAt = -10000;
  // comfort energies
  petEnergy = 0;
  chinEnergy = 0;
  hadHeartyPet = false;
  petEndedAt = -10000;

  resetStrokes(): void {
    this.lastX = null;
    this.lastY = null;
    this.anchorX = null;
    this.anchorY = null;
    this.dirX = 0;
    this.dirY = 0;
    this.travel = 0;
    this.reverseTravel = 0;
    this.strokeCount = 0;
  }

  /**
   * One cursor sample over the pet (px, py in stage pixels). When the back-and-forth stroke is
   * established (≥ 2 strokes) the sample adds energy to the zone under it and that zone is returned;
   * otherwise null.
   */
  feed(px: number, py: number, now: number, zoneAt: (px: number, py: number) => RubZone): RubZone | null {
    let hit: RubZone | null = null;
    if (this.lastX !== null && this.lastY !== null) {
      const dx = px - this.lastX;
      const dy = py - this.lastY;
      const dist = Math.hypot(dx, dy);
      if (dist > 1.5 && dist < 80) {
        this.lastMoveAt = now;
        const MIN_STROKE_PX = 14;
        const REQUIRED_STROKES = 2;
        if (this.anchorX === null || this.anchorY === null) {
          this.anchorX = this.lastX;
          this.anchorY = this.lastY;
        }
        if (this.dirX === 0 && this.dirY === 0) {
          const vx = px - this.anchorX;
          const vy = py - this.anchorY;
          const segLen = Math.hypot(vx, vy);
          if (segLen >= MIN_STROKE_PX) {
            this.dirX = vx / segLen;
            this.dirY = vy / segLen;
            this.travel = segLen;
            this.reverseTravel = 0;
          }
        } else {
          const ux = dx / dist;
          const uy = dy / dist;
          const dot = ux * this.dirX + uy * this.dirY;
          if (dot >= 0.35) {
            this.travel += dist;
            this.reverseTravel = Math.max(0, this.reverseTravel - dist * 0.5);
          } else {
            this.reverseTravel += dist;
            if (this.travel >= MIN_STROKE_PX && this.reverseTravel >= MIN_STROKE_PX) {
              this.strokeCount += 1;
              this.dirX = ux;
              this.dirY = uy;
              this.travel = this.reverseTravel;
              this.reverseTravel = 0;
              this.anchorX = this.lastX;
              this.anchorY = this.lastY;
            }
          }
        }
        if (this.strokeCount >= REQUIRED_STROKES) {
          hit = zoneAt(px, py);
          if (hit === 'chin') {
            this.chinEnergy = Math.min(1.4, this.chinEnergy + dist * 0.018);
          } else {
            this.petEnergy = Math.min(1, this.petEnergy + dist * 0.015);
            if (this.petEnergy > 0.55) this.hadHeartyPet = true;
          }
        }
      }
    } else {
      this.anchorX = px;
      this.anchorY = py;
    }
    this.lastX = px;
    this.lastY = py;
    return hit;
  }

  /** Brain2D.stepInputSafety: a half-done stroke expires after 2.2 s without movement. */
  expire(now: number): void {
    if (this.strokeCount > 0 && now - this.lastMoveAt > 2200) this.resetStrokes();
  }

  /** Brain2D.step: chin-scratch energy decay (slower while the cursor stays on the pet). */
  decayChin(dt: number, cursorOverPet: boolean): void {
    this.chinEnergy = Math.max(0, this.chinEnergy - dt * (cursorOverPet ? 0.2 : 0.95));
  }

  /** Brain2D.stepComfort: pet energy decay. */
  decayPet(dt: number, cursorOverPet: boolean): void {
    this.petEnergy = Math.max(0, this.petEnergy - dt * (cursorOverPet ? 0.22 : 1.15));
  }

  /** Brain2D.step: a hearty pet that has faded marks its end (feeds the knead reward). */
  markHeartyEnd(now: number): void {
    if (this.hadHeartyPet && this.petEnergy < 0.14 && this.petEndedAt < now - 8000) this.petEndedAt = now;
  }

  /** Brain2D.applyRemotePet. */
  remotePet(zone: RubZone): void {
    if (zone === 'chin') {
      this.chinEnergy = Math.min(1.4, Math.max(this.chinEnergy + 0.42, 0.92));
    } else {
      this.petEnergy = Math.min(1, Math.max(this.petEnergy + 0.34, 0.72));
      if (this.petEnergy > 0.55) this.hadHeartyPet = true;
    }
  }

  /** Brain2D.triggerHappyDemo. */
  happy(durationMs: number): void {
    this.petEnergy = Math.max(this.petEnergy, Math.min(3.5, 0.8 + durationMs / 1000));
  }

  /** Brain2D.triggerChinScratchDemo. */
  chinDemo(durationMs: number): void {
    this.chinEnergy = Math.max(this.chinEnergy, Math.min(3.5, 0.9 + durationMs / 1100));
  }

  clearEnergies(): void {
    this.petEnergy = 0;
    this.chinEnergy = 0;
  }

  /** Thresholds Brain2D uses. */
  get petBlocksSleep(): boolean {
    return this.petEnergy >= 0.15;
  }
  get petSquint(): boolean {
    return this.petEnergy > 0.3;
  }
  get chinActive(): boolean {
    return this.chinEnergy > 0.22;
  }
}
