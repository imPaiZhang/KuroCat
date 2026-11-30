/**
 * Brain2D — the 2D pet's behaviour brain: input state, mood state machine and its timers
 * (sleep, annoy→cross, curious, idle vignettes, scruff/drag, dizzy, boop, chin scratch, tail poke,
 * edge peek, privacy), the treat (猫条) phase machine and the key/tail hold bookkeeping.
 *
 * P1 / B4a ("搬家"): every field and method below was moved verbatim out of KuroCatEngine
 * (src/catEngine.ts); names are unchanged. The four `step*` / `gazeBasis` methods are the Brain
 * parts of the old update(), called by the engine at exactly the same spot, so evaluation order
 * (seeded RNG draws, audio calls, spring kicks) is unchanged.
 *
 * Each frame `step()` creates a BrainFrame (src/pet/types.ts): the engine's posture / tail / blink /
 * gaze / paw code reads its `gates` + `vignette`; `publish()` snapshots the continuous params at the
 * end of update().
 *
 * P1 / B4c: the Brain no longer touches KuroCatEngine. Everything goes through `this.port` (BrainPort2D,
 * ./port2d.ts): side effects (Avatar spring impulses, FX particles, render pacing wakes, sprite-avatar
 * cues, sound cues, host callbacks) are *immediate intents* — `fx()` logs them into the frame's intents
 * and applies them on the spot, at the very place the direct call used to be; Avatar / Scene values it
 * needs are read through port queries. State that only the Brain writes moved in here (treat prop and
 * lick envelopes, breath / tail-drift / dizzy phases, boop shake, tail-poke recoil, and the tail
 * occupancy `tailHold`, of which the engine's `catTail` is a view).
 *
 * P1 / B4b: the limb choices (key → paw/tail, pointer → left paw, gamepad third-hand tail, the per-frame
 * paw mode of updatePaw) are pure functions in ./limbs2d.ts. The wrappers at the end of this class feed
 * them the Brain state; `stepLimbs()` fills `frame.limbs`. The engine (Avatar) applies the decisions and
 * keeps the IK / drawing.
 */
import { sampleTailYowlMouth } from '../audio';
import { CURIOUS_DEFAULT_MS, MOUSE_BUSY_MS, peekParamAmount, sleepAfterMs as sleepAfterMsFor } from './tuning';
import { WAG_DEFAULT_MS, WagState } from './wag';
import type { PetTapZone } from '../petInteraction';
import type { TreatFlavor, TreatPhase, TreatStatusSnapshot } from '../treatTypes';
import { DEFAULT_TAIL_KEY_IDS, type TailKeyMode } from '../tailKeyTypes';
import type { IdleFidget, PeekEdge, Vec2 } from '../catEngine';
import type {
  BehaviorState,
  BrainFrame,
  BrainGates,
  ContinuousParams,
  Intent,
  VignetteFrame,
} from '../pet/types';
import { MAX_PENDING_INTENTS, type BrainPort2D, type ImmediateIntent } from './port2d';
import type { PetRuntime } from '../pet/runtime';
import { PetRuntimeHost } from '../pet/runtime';
import { Spring } from '../pet/spring';
import {
  assignGamepadTail,
  gamepadTailGate,
  latestHeldKeyFor,
  limbCommand,
  limbModeForPaw,
  selectPawMode,
  type HeldKeyEntry,
  type PawDecision,
  type PawSide,
  type PawSnapshot,
} from './limbs2d';

/** Same curve as the local helper in the original update() (used by gazeBasis). */
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class Brain2D extends PetRuntimeHost {
  /** The Brain's only way out (P1/B4c): immediate intents, drives and queries. */
  readonly port: BrainPort2D;

  constructor(port: BrainPort2D, runtime: PetRuntime) {
    super(runtime);
    this.port = port;
  }

  /** The current frame's output (created by step(); null before the first update). */
  frame: BrainFrame | null = null;

  /** Intents emitted since the last publish(); becomes the next / current frame's `intents`. */
  private intentLog: Intent[] = [];

  /**
   * Immediate intent (P1/B4c, notes/p1-intent-protocol.md §8): record it for BrainFrame.intents, then
   * apply it synchronously through the port — same moment, same order as the old direct call.
   */
  private fx(intent: ImmediateIntent): void {
    if (this.intentLog.length >= MAX_PENDING_INTENTS) this.intentLog.shift();
    this.intentLog.push(intent);
    this.port.apply(intent);
  }

  // ---- P1/B4c: state moved in from KuroCatEngine (only the Brain writes it; Avatar / Scene read it) ----
  // Treat prop + lick envelopes (driven by the treat phase machine, drawn by Scene2D / the cat rig).
  treatTipX = 310;
  treatTipY = 148;
  treatGoalX = 310;
  treatGoalY = 148;
  treatLickAmt = 0;
  treatBlissAmt = 0;
  treatImpatientAmt = 0;
  treatPopScale = 0;
  treatLickPhase = 0;
  treatPawBouncePhase = 0;
  treatSniffPhase = 0;
  treatLastLickCycle = 0;
  // Tail-poke recoil (kicked and stepped by the Brain, drawn by the rig).
  tailRecoilSpring = new Spring(0, 7.6, 0.42);
  // Phase oscillators integrated in step() (rates depend on Brain state).
  breathPhase = 0;
  tailDriftPhase = 0;
  dizzyPhase = 0;
  dizzyWobblePhase = 0;
  dizzyStarPhase = 0;
  boopShake = 0;
  tailRecoil = 0;
  /** Snapshot of the Avatar's tail curve at the first poke of a series (the recoil tucks from it). */
  tailLastPokePts: Vec2[] = [];

  /**
   * Tail occupancy (P1/B4c, was part of KuroCatEngine.catTail): which keys the tail holds, when it last
   * patted, when it let go, and whether it is out. The engine's `catTail` exposes these four as read-only
   * accessors (so the legacy `catTail` object — and its baseline hash — keep their shape); the Avatar
   * changes them only through the tail* methods below.
   */
  readonly tailHold = {
    heldVks: new Set<number>(),
    patAt: -10000,
    releaseAt: -10000,
    active: false,
  };

  /** Key press booked on the tail: claims it, returns ms since the previous pat (windup gate). */
  tailClaimKey(vk: number, now: number): number {
    this.tailHold.active = true;
    this.tailHold.heldVks.add(vk);
    this.catTailHeldAt.set(vk, now);
    const sinceLastPat = now - this.tailHold.patAt;
    this.tailHold.patAt = now;
    return sinceLastPat;
  }

  /** Tail pats without holding a key (tail-key preview, gamepad third hand). */
  tailPat(now: number, releaseAt: number): void {
    this.tailHold.active = true;
    this.tailHold.patAt = now;
    this.tailHold.releaseAt = releaseAt;
  }

  /** KeyUp: the tail lets go of `vk` (release time = now when it holds nothing any more). */
  tailReleaseKey(vk: number): void {
    if (this.tailHold.heldVks.has(vk)) {
      this.tailHold.heldVks.delete(vk);
      this.catTailHeldAt.delete(vk);
      if (this.tailHold.heldVks.size === 0) {
        this.tailHold.releaseAt = this.clock.now();
      }
    }
  }

  /** Gamepad third hand released: release time = now unless keys still hold the tail. */
  tailReleaseIfFree(now: number): void {
    if (this.tailHold.heldVks.size === 0) {
      this.tailHold.releaseAt = now;
    }
  }

  /** Gamepad switched off: retract unless keys still hold the tail. */
  tailRetractIfFree(): void {
    if (this.tailHold.heldVks.size === 0) {
      this.tailHold.active = false;
    }
  }

  /** The Avatar's release hold ran out: the tail is back. */
  tailRetract(): void {
    this.tailHold.active = false;
  }

  /** Privacy / asleep: tail drops everything. */
  tailDrop(): void {
    this.tailHold.active = false;
    this.tailHold.heldVks.clear();
  }

  /** Layout switch: forget every key the tail held. */
  tailClearHolds(): void {
    this.tailHold.heldVks.clear();
    this.catTailHeldAt.clear();
  }

  public privacyMode = false;
  public tailKeyMode: TailKeyMode = 'smart';
  tailKeyIdSet = new Set<string>(DEFAULT_TAIL_KEY_IDS);
  privacyClose = 0;
  privacyTypingAt = -10000;
  lastMouseNX = 0.5;
  hasGlobalScreenCursor = false;
  eyeGazeMode: 'screen' | 'window' = 'screen';
  treatActive = false;
  treatFlavor: TreatFlavor = 'tuna';
  treatPhase: TreatPhase = 'idle';
  treatAmount = 1.0;
  treatFedCount = 0;
  treatAutoDemo = false;
  treatAutoStartMs = 0;
  treatSqueezing = false;
  treatHasPointer = false;
  treatPointerClientX = 0;
  treatPointerClientY = 0;
  treatNearTime = 0;
  treatSwatUntil = -10000;
  treatSwatSide: -1 | 1 = 1;
  treatAfterglowUntil = -10000;
  treatNextHeartAt = 0;
  treatLastEmitMs = 0;

  public setPrivacyMode(active: boolean): void {
    this.fx({ type: 'pace', level: 'action' });
    this.privacyMode = active;
    this.fx({ type: 'spriteCue', cue: 'privacyModeChanged', active: active });
    if (active) {
      this.dizzyUntil = -10000;
      this.dizzyAmount = 0;
      this.tailYowlStartAt = -10000;
      this.tailYowlAmount = 0;
      this.tailYowlWidth = 1;
      this.resetScruffShakeDetector();
      this.heldKeys.clear();
      this.tailHold.heldVks.clear();
      this.catTailHeldAt.clear();
      this.tailHold.active = false;
      this.fx({ type: 'keyVisualsReset' });
    }
  }

  public onPrivacyTyping(): void {
    this.privacyTypingAt = this.clock.now();
    this.fx({ type: 'pace', level: 'action', at: this.privacyTypingAt });
    if (this.port.isSprite()) {
      this.fx({ type: 'spriteCue', cue: 'privacyTyping' });
    } else {
      this.fx({ type: 'springKick', spring: 'squash', impulse: 0.65 });
    }
  }

  public startTreatMode(flavor?: TreatFlavor): void {
    if (this.port.isSprite()) return;
    if (flavor) {
      this.treatFlavor = flavor;
    }
    const now = this.clock.now();
    this.fx({ type: 'pace', level: 'action', at: now });
    this.lastInputAt = now;
    this.asleep = false;
    this.isCross = false;
    this.annoy = 0;
    this.idleAct = null;
    this.treatActive = true;
    this.treatAmount = 1.0;
    this.treatPhase = 'tracking';
    this.treatNearTime = 0;
    this.treatSwatUntil = -10000;
    this.treatAfterglowUntil = -10000;
    this.treatLastLickCycle = Math.floor(this.treatLickPhase / (Math.PI * 2));
    this.treatNextHeartAt = now + 260;
    const mouth = this.port.treatMouth();
    this.treatGoalX = mouth.x + 88;
    this.treatGoalY = mouth.y - 12;
    if (this.treatPopScale < 0.05) {
      this.treatTipX = this.treatGoalX;
      this.treatTipY = this.treatGoalY;
    }
    this.emitTreatStatus(true);
  }

  public stopTreatMode(): void {
    const wasActive = this.treatActive || this.treatPhase !== 'idle' || this.treatAutoDemo;
    this.treatActive = false;
    this.treatAutoDemo = false;
    this.treatSqueezing = false;
    this.treatHasPointer = false;
    this.treatPhase = 'idle';
    this.treatNearTime = 0;
    this.treatSwatUntil = -10000;
    this.treatAfterglowUntil = -10000;
    if (wasActive) {
      this.fx({ type: 'pace', level: 'action' });
      this.emitTreatStatus(true);
    }
  }

  public setTreatFlavor(flavor: TreatFlavor): void {
    this.treatFlavor = flavor;
    this.fx({ type: 'pace', level: 'action' });
    this.emitTreatStatus(true);
  }

  public setTreatPointer(clientX: number, clientY: number, squeezing: boolean): void {
    this.treatPointerClientX = clientX;
    this.treatPointerClientY = clientY;
    this.treatHasPointer = true;
    this.treatSqueezing = Boolean(squeezing);
    if (this.treatActive) {
      this.lastInputAt = this.clock.now();
      this.fx({ type: 'pace', level: 'action' });
    }
  }

  public setTreatAutoDemo(enabled: boolean): void {
    const next = Boolean(enabled);
    this.treatAutoDemo = next;
    this.treatAutoStartMs = this.clock.now();
    if (next && (!this.treatActive || this.treatPhase === 'idle' || this.treatPhase === 'afterglow')) {
      this.startTreatMode(this.treatFlavor);
    }
    this.fx({ type: 'pace', level: 'action' });
    this.emitTreatStatus(true);
  }

  /**
   * Sleep report for hosts (P1/B5r, 拍板 10/21). Same shape as KuroCatEngine3D.getSleepStatus:
   * the threshold is the one step() really uses (embedded 20 s, desktop 28 s). Read-only, no side effects.
   */
  public getSleepStatus(): { asleep: boolean; sleepAmt: number; idleSec: number; sleepAfterSec: number } {
    return {
      asleep: this.asleep,
      sleepAmt: this.sleepAmount,
      idleSec: Math.max(0, this.clock.now() - this.lastInputAt) / 1000,
      sleepAfterSec: sleepAfterMsFor(this.port.isEmbedded()) / 1000,
    };
  }

  public getTreatStatus(): TreatStatusSnapshot {
    return {
      active: this.treatActive,
      phase: this.treatPhase,
      amount: Math.max(0, Math.min(1, this.treatAmount)),
      flavor: this.treatFlavor,
      fedCount: this.treatFedCount,
      autoDemo: this.treatAutoDemo,
    };
  }

  emitTreatStatus(force = false): void {
    if (!this.port.wantsTreatStatus()) return;
    const nowMs = this.clock.now();
    if (!force && nowMs - this.treatLastEmitMs < 65) return;
    this.treatLastEmitMs = nowMs;
    this.fx({ type: 'treatStatus', status: this.getTreatStatus() });
  }

  updateTreatState2D(dt: number, now: number): void {
    const rate = (k: number) => 1 - Math.exp(-k * dt);
    if (!this.treatActive) {
      this.treatPopScale += (0 - this.treatPopScale) * rate(14);
      if (this.treatPopScale < 0.005) this.treatPopScale = 0;
      this.treatLickAmt += (0 - this.treatLickAmt) * rate(14);
      this.treatBlissAmt += (0 - this.treatBlissAmt) * rate(9);
      this.treatImpatientAmt += (0 - this.treatImpatientAmt) * rate(12);
      return;
    }

    if (this.privacyMode || this.peekEdge !== 'none') {
      this.stopTreatMode();
      return;
    }

    this.lastInputAt = now;
    const mouth = this.port.treatMouth();
    let squeezingNow = this.treatSqueezing;

    if (this.treatAutoDemo) {
      const autoSec = (now - this.treatAutoStartMs) / 1000;
      if (this.treatPhase === 'afterglow') {
        squeezingNow = false;
      } else if (autoSec < 0.85) {
        const u = autoSec / 0.85;
        this.treatGoalX = mouth.x + 92 + Math.sin(u * Math.PI * 2) * 18;
        this.treatGoalY = mouth.y - 12 + Math.cos(u * Math.PI * 2) * 14;
        squeezingNow = false;
      } else if (autoSec < 1.25) {
        const u = Math.max(0, Math.min(1, (autoSec - 0.85) / 0.40));
        const su = u * u * (3 - 2 * u);
        this.treatGoalX = mouth.x + 92 * (1 - su) + 4 * su;
        this.treatGoalY = mouth.y + 2 * (1 - su) + 4 * su;
        squeezingNow = false;
      } else {
        this.treatGoalX = mouth.x + 3 + Math.sin(this.treatLickPhase * 0.25) * 3.0;
        this.treatGoalY = mouth.y + 4;
        squeezingNow = true;
      }
    } else if (this.treatHasPointer) {
      const p = this.port.clientToLogical(this.treatPointerClientX, this.treatPointerClientY);
      if (p) {
        this.treatGoalX = Math.max(24, Math.min(this.port.scene.logicalW - 24, p.x));
        this.treatGoalY = Math.max(24, Math.min(this.port.scene.logicalH - 54, p.y));
      }
    }

    const prevPhase = this.treatPhase;
    const dist = Math.hypot(this.treatGoalX - mouth.x, this.treatGoalY - mouth.y);
    const nearMouth = dist < 82;

    if (this.treatPhase === 'afterglow') {
      if (now >= this.treatAfterglowUntil) {
        if (this.treatAutoDemo) {
          this.treatAmount = 1.0;
          this.treatPhase = 'tracking';
          this.treatAutoStartMs = now;
          this.treatNearTime = 0;
        } else {
          this.stopTreatMode();
          return;
        }
      }
    } else if (nearMouth && squeezingNow && this.treatAmount > 0.001) {
      this.treatPhase = 'licking';
      this.treatNearTime = 0;
      this.treatSwatUntil = -10000;
      this.treatGoalX = this.treatGoalX * 0.42 + (mouth.x + 4) * 0.58;
      this.treatGoalY = this.treatGoalY * 0.42 + (mouth.y + 6) * 0.58;

      this.treatAmount = Math.max(0, this.treatAmount - dt * 0.235);
      this.treatLickPhase = (this.treatLickPhase + dt * 15.8) % (Math.PI * 200);
      const lickCycle = Math.floor(this.treatLickPhase / (Math.PI * 2));
      if (lickCycle !== this.treatLastLickCycle) {
        this.treatLastLickCycle = lickCycle;
        this.fx({ type: 'sfx', cue: 'treatLick' });
        this.fx({ type: 'springKick', spring: 'squash', impulse: 0.35 });
      }

      if (now >= this.treatNextHeartAt) {
        this.treatNextHeartAt = now + 360 + this.rng.next() * 200;
        const side = this.rng.next() < 0.5 ? -1 : 1;
        this.fx({ type: 'fxSpawn', particle: {
          kind: 'heart',
          x: mouth.x + side * (36 + this.rng.next() * 14),
          y: mouth.y - 16 + this.rng.next() * 10,
          vx: side * 10,
          vy: -36 - this.rng.next() * 12,
          size: 13 + this.rng.next() * 3,
          createdAt: now,
          lifetime: 1350,
        } });
      }

      if (this.treatAmount <= 0.001) {
        this.treatAmount = 0;
        this.treatPhase = 'afterglow';
        this.treatAfterglowUntil = now + 2550;
        this.treatFedCount += 1;
        this.fx({ type: 'sfx', cue: 'treatFinish' });
        this.fx({ type: 'springKick', spring: 'squash', impulse: -0.85 });
        for (const side of [-1, 0, 1] as const) {
          this.fx({ type: 'fxSpawn', particle: {
            kind: side === 0 ? 'sparkle' : 'heart',
            x: mouth.x + side * 38,
            y: mouth.y - 24 - (side === 0 ? 14 : 0),
            vx: side * 24,
            vy: -44,
            size: side === 0 ? 13 : 14,
            createdAt: now,
            lifetime: 1450,
          } });
        }
        this.emitTreatStatus(true);
      }
    } else if (nearMouth) {
      this.treatNearTime += dt;
      if (this.treatNearTime > 3.0 && now > this.treatSwatUntil + 1400) {
        this.treatSwatUntil = now + 950;
        this.treatSwatSide = this.treatGoalX < mouth.x ? -1 : 1;
        this.treatNearTime = 1.2;
        this.fx({ type: 'sfx', cue: 'treatSwat' });
        this.fx({ type: 'springKick', spring: 'squash', impulse: 0.55 });
        this.fx({ type: 'fxSpawn', particle: {
          kind: 'sparkle',
          x: this.treatTipX,
          y: this.treatTipY - 12,
          vx: this.treatSwatSide * 18,
          vy: -22,
          size: 11,
          createdAt: now,
          lifetime: 550,
        } });
      }
      this.treatPhase = now < this.treatSwatUntil ? 'impatient' : 'approach';
    } else {
      this.treatNearTime = Math.max(0, this.treatNearTime - dt * 1.4);
      this.treatPhase = now < this.treatSwatUntil ? 'impatient' : 'tracking';
    }

    if (this.treatPhase === 'afterglow') {
      this.treatLickPhase = (this.treatLickPhase + dt * 7.8) % (Math.PI * 200);
    } else if (this.treatPhase !== 'licking') {
      this.treatPawBouncePhase = (this.treatPawBouncePhase + dt * (this.treatPhase === 'approach' ? 9.5 : 6.4)) % (Math.PI * 2);
      this.treatSniffPhase = (this.treatSniffPhase + dt * 13.0) % (Math.PI * 2);
    }

    const isLicking = this.treatPhase === 'licking';
    const isAfterglow = this.treatPhase === 'afterglow';
    const isImpatient = this.treatPhase === 'impatient';
    this.treatLickAmt += ((isLicking ? 1 : 0) - this.treatLickAmt) * rate(isLicking ? 18 : 12);
    this.treatBlissAmt += ((isLicking || isAfterglow ? 1 : 0) - this.treatBlissAmt) * rate(12);
    this.treatImpatientAmt += ((isImpatient ? 1 : 0) - this.treatImpatientAmt) * rate(16);
    const wantPop = isAfterglow ? 0 : 1;
    this.treatPopScale += (wantPop - this.treatPopScale) * rate(wantPop ? 18 : 14);

    const follow = rate(isLicking ? 24 : 20);
    this.treatTipX += (this.treatGoalX - this.treatTipX) * follow;
    this.treatTipY += (this.treatGoalY - this.treatTipY) * follow;
    if (isImpatient) {
      const swatWave = Math.sin(Math.max(0, Math.min(1, (this.treatSwatUntil - now) / 950)) * Math.PI);
      this.treatTipX += this.treatSwatSide * swatWave * 4.5;
    }

    if (prevPhase !== this.treatPhase || isLicking) {
      this.emitTreatStatus(prevPhase !== this.treatPhase);
    }
  }

  public setTailKeyConfig(mode: TailKeyMode, keyIds: readonly string[]): void {
    const valid: TailKeyMode =
      mode === 'custom' || mode === 'edge' || mode === 'off' ? mode : 'smart';
    this.tailKeyMode = valid;
    this.tailKeyIdSet = new Set(
      (Array.isArray(keyIds) ? keyIds : []).map((id) => String(id).trim().toLowerCase()).filter(Boolean),
    );
    if (this.tailKeyMode === 'off') {
      this.tailHold.active = false;
      this.tailHold.heldVks.clear();
      this.catTailHeldAt.clear();
    }
    this.fx({ type: 'pace', level: 'action' });
  }

  public setPeekEdge(edge: PeekEdge): void {
    const next: PeekEdge = edge === 'left' || edge === 'right' ? edge : 'none';
    const hadPreview = this.peekPreviewEdge !== 'none';
    this.peekPreviewEdge = 'none';
    if (next !== this.peekEdge) {
      this.peekEdge = next;
      if (next !== 'none') {
        this.peekVisualEdge = next;
        this.isCross = false;
        this.annoy = 0;
        this.idleAct = null;
        this.asleep = false;
        this.peekSpring.kick(1.4);
      } else {
        this.fx({ type: 'springKick', spring: 'squash', impulse: 2.6 });
        this.fx({ type: 'sfx', cue: 'softLand' });
      }
      this.fx({ type: 'pace', level: 'action' });
    } else if (hadPreview) {
      this.fx({ type: 'pace', level: 'action' });
    }
  }

  /** Live drag preview: cat preemptively tucks desk & peeks its head while still dragged at a screen edge (Option 2, no neon bar!). */
  public setPeekPreview(edge: PeekEdge): void {
    const next: PeekEdge = edge === 'left' || edge === 'right' ? edge : 'none';
    if (next !== this.peekPreviewEdge) {
      this.peekPreviewEdge = next;
      if (next !== 'none') {
        this.peekVisualEdge = next;
        this.fx({ type: 'springKick', spring: 'earPerk', impulse: 1.6 });
      }
      this.fx({ type: 'pace', level: 'action' });
    }
  }

  public getPeekEdge(): PeekEdge {
    return this.peekEdge;
  }

  public callCatByName(): void {
    if (this.privacyMode) return;
    const now = this.clock.now();
    this.wakeCat(now, 'gentle');
    this.fx({ type: 'springKick', spring: 'squash', impulse: 2.0 });
    this.fx({ type: 'earTwitch', side: 'left', amount: 1 });
    this.fx({ type: 'earTwitch', side: 'right', amount: 0.85 });
    this.curiousUntil = now + 2800;
    this.fx({ type: 'nameTagGlint', kick: 1.15 });
    const head = this.port.spinePoint(0.20, 0);
    for (const s of [-1, 1] as const) {
      this.fx({ type: 'fxSpawn', particle: {
        kind: 'heart',
        x: head.x + s * 42,
        y: head.y - 34,
        vx: s * 14,
        vy: -42,
        size: 13,
        createdAt: now,
        lifetime: 1050,
      } });
      this.fx({ type: 'fxSpawn', particle: {
        kind: 'sparkle',
        x: head.x - s * 54,
        y: head.y - 16,
        vx: -s * 8,
        vy: -24,
        size: 11,
        createdAt: now,
        lifetime: 780,
      } });
    }
    this.fx({ type: 'pace', level: 'action' });
  }

  public applyRemoteTap(zone: PetTapZone): void {
    if (!zone || this.privacyMode) return;
    if (zone === 'tail') {
      this.triggerTailPokeDemo();
    } else if (zone === 'nose' || zone === 'head' || zone === 'chin') {
      if (this.port.isSprite()) {
        this.wakeCat(this.clock.now(), 'gentle');
        this.petEnergy = Math.max(this.petEnergy, 0.72);
        this.fx({ type: 'springKick', spring: 'squash', impulse: 1.2 });
        this.fx({ type: 'pace', level: 'action' });
      } else {
        // Hover-rub handles petting/chin-scratch; direct click on face/head immediately triggers cross-eyed boop!
        this.triggerBoopDemo();
      }
    } else if (zone === 'body') {
      this.wakeCat(this.clock.now(), 'gentle');
      this.fx({ type: 'springKick', spring: 'squash', impulse: 1.8 });
      if (this.rng.next() < 0.5) this.fx({ type: 'earTwitch', side: 'left', amount: 1 });
      else this.fx({ type: 'earTwitch', side: 'right', amount: 1 });
      this.fx({ type: 'pace', level: 'action' });
    }
  }

  public applyRemotePet(zone: 'head' | 'chin', _petX = 0): void {
    if (this.privacyMode) return;
    const now = this.clock.now();
    if (zone === 'chin' && !this.port.isSprite()) {
      this.chinScratchEnergy = Math.min(1.4, Math.max(this.chinScratchEnergy + 0.42, 0.92));
      this.nextHeartAt = Math.min(this.nextHeartAt, now + 140);
    } else {
      this.petEnergy = Math.min(1, Math.max(this.petEnergy + 0.34, 0.72));
      if (this.petEnergy > 0.55) {
        this.hadHeartyPet = true;
      }
    }
    this.wakeCat(now, 'gentle');
    this.wakeAt = -10000;
    this.isCross = false;
    this.annoy = 0;
    this.fx({ type: 'pace', level: 'action', at: now });
  }

  public setDragging(dragging: boolean, velX = 0): void {
    const now = this.clock.now();
    const wasActive = this.isDragging || now < this.scruffDemoUntil;
    this.isDragging = Boolean(dragging);
    if (dragging) {
      this.scruffDemoUntil = -10000;
      this.wakeCat(now, 'gentle');
      this.wakeAt = -10000;
      this.isCross = false;
      this.annoy = 0;
      this.idleAct = null;
      this.curiousUntil = -10000;
      this.tailYowlStartAt = -10000;
      this.tailYowlAmount = 0;
      this.tailYowlWidth = 1;
      this.scruffDragVelX = Math.max(-2.8, Math.min(2.8, velX));
      if (!wasActive) {
        this.resetScruffShakeDetector();
        this.scruffSpring.kick(2.6);
        this.scruffSwingSpring.kick((this.rng.next() < 0.5 ? -1 : 1) * 1.9);
      }
      this.fx({ type: 'pace', level: 'action', at: now });
    } else {
      this.scruffDemoUntil = -10000;
      this.scruffDragVelX = 0;
      this.resetScruffShakeDetector();
      if (wasActive && this.scruffAmount > 0.22) {
        this.onScruffLand(now);
      }
      this.fx({ type: 'pace', level: 'action', at: now });
    }
  }

  public updateDragVelocity(velX: number, velY = 0): void {
    if (!this.isDragging) return;
    const clampedX = Math.max(-2.8, Math.min(2.8, velX));
    const clampedY = Math.max(-2.8, Math.min(2.8, velY));
    this.scruffDragVelX = this.scruffDragVelX * 0.40 + clampedX * 0.60;
    this.scruffSwingSpring.kick(-clampedX * 2.1);
    if (!this.port.isSprite() && !this.privacyMode) {
      this.recordScruffShake(clampedX, clampedY, this.clock.now());
    }
    this.fx({ type: 'pace', level: 'action' });
  }

  resetScruffShakeDetector(): void {
    this.scruffShakeXDir = 0;
    this.scruffShakeXOpp = 0;
    this.scruffShakeXTimes = [];
    this.scruffShakeYDir = 0;
    this.scruffShakeYOpp = 0;
    this.scruffShakeYTimes = [];
    this.scruffShakeLastAt = -10000;
  }

  recordScruffShake(velX: number, velY: number, now: number): void {
    if (now - this.scruffShakeLastAt > 700) {
      this.scruffShakeXDir = 0;
      this.scruffShakeXOpp = 0;
      this.scruffShakeYDir = 0;
      this.scruffShakeYOpp = 0;
    }
    this.scruffShakeLastAt = now;

    const checkAxis = (
      vel: number,
      dir: -1 | 0 | 1,
      opp: number,
      times: number[],
    ): { dir: -1 | 0 | 1; opp: number; times: number[]; triggered: boolean } => {
      const mag = Math.abs(vel);
      if (mag < 0.08) return { dir, opp, times, triggered: false };
      const sign: -1 | 1 = vel > 0 ? 1 : -1;
      if (dir === 0) {
        const nextOpp = opp + mag;
        if (nextOpp >= 0.80) return { dir: sign, opp: 0, times, triggered: false };
        return { dir: 0, opp: nextOpp, times, triggered: false };
      }
      if (sign === dir) {
        return { dir, opp: Math.max(0, opp - mag * 0.5), times, triggered: false };
      }
      const nextOpp = opp + mag;
      if (nextOpp >= 1.15) {
        const lastTs = times.length > 0 ? times[times.length - 1] : -10000;
        const recent = times.filter((ts) => now - ts <= 2400);
        if (now - lastTs >= 90) {
          recent.push(now);
        }
        const triggered = recent.length >= 3;
        return {
          dir: sign,
          opp: 0,
          times: triggered ? recent.slice(-2) : recent,
          triggered,
        };
      }
      return { dir, opp: nextOpp, times, triggered: false };
    };

    const rx = checkAxis(velX, this.scruffShakeXDir, this.scruffShakeXOpp, this.scruffShakeXTimes);
    this.scruffShakeXDir = rx.dir;
    this.scruffShakeXOpp = rx.opp;
    this.scruffShakeXTimes = rx.times;

    const ry = checkAxis(velY, this.scruffShakeYDir, this.scruffShakeYOpp, this.scruffShakeYTimes);
    this.scruffShakeYDir = ry.dir;
    this.scruffShakeYOpp = ry.opp;
    this.scruffShakeYTimes = ry.times;

    if (rx.triggered || ry.triggered) {
      this.triggerDizzyDemo(3800);
      this.fx({ type: 'interactionSync', event: { kind: 'emotion', emotion: 'dizzy', source: 'desktop' } });
    }
  }

  onScruffLand(now: number): void {
    this.fx({ type: 'pace', level: 'action', at: now });
    if (now < this.dizzyUntil) {
      this.dizzyUntil = Math.max(this.dizzyUntil, now + 2800);
    }
    this.fx({ type: 'springKick', spring: 'squash', impulse: 4.6 });
    this.fx({ type: 'springKick', spring: 'deskHop', impulse: -16 });
    this.fx({ type: 'sfx', cue: 'softLand' });
    const basePt = this.port.spinePoint(1.0, 0);
    for (const s of [-1, 1] as const) {
      this.fx({ type: 'fxSpawn', particle: {
        kind: 'dust',
        x: basePt.x + s * 44,
        y: basePt.y - 2,
        vx: s * 42,
        vy: -16 - this.rng.next() * 10,
        size: 6.2,
        createdAt: now,
        lifetime: 440,
      } });
    }
  }

  public getStateSummary(): { mood: string; activeIdle: string | null; peekEdge: PeekEdge } {
    const now = this.clock.now();
    const previewActive = this.peekPreviewEdge !== 'none';
    const scruffActive = !previewActive && (this.isDragging || now < this.scruffDemoUntil || this.scruffAmount > 0.35);
    let mood = '平静待机 🐾';
    if (this.privacyMode) mood = '隐私防偷窥 🙈';
    else if (previewActive) {
      mood = this.peekVisualEdge === 'left' ? '松手贴左边偷看 👀' : '松手贴右边偷看 👀';
    } else if (this.dizzyAmount > 0.15) mood = '被晃晕啦 😵‍💫';
    else if (scruffActive) mood = '被拎起后颈皮 🫳';
    else if (this.peekAmount > 0.45) {
      mood = this.peekVisualEdge === 'left' ? '左侧贴边偷看 👀' : '右侧贴边偷看 👀';
    } else if (this.boopAmount > 0.15) mood = '戳鼻头斗鸡眼 🤧';
    else if (this.isCross) mood = '生气飞机耳 💢';
    else if (this.tailGlanceAmount > 0.25) mood = '被戳尾巴警惕 ⚡';
    else if (this.chinAmount > 0.25) mood = '挠下巴超享受 💛';
    else if (this.sleepAmount > 0.5) mood = '打瞌睡 Zzz';
    else if (this.idleAct?.kind === 'doze') mood = '点头钓鱼犯困 😵‍💫';
    else if (this.idleAct?.kind === 'yawn') mood = '打哈欠 🥱';
    else if (this.idleAct?.kind === 'stretch') mood = '伸大懒腰 🐱';
    else if (this.idleAct?.kind === 'groom') mood = '舔爪洗脸 🐾';
    else if (this.idleAct?.kind === 'knead') mood = '键盘踩奶 🍞';
    else if (now < this.curiousUntil) mood = '好奇大圆瞳 ✨';
    else if (this.squintAmount > 0.35) mood = '摸头呼噜中 💛';
    return { mood, activeIdle: this.idleAct?.kind ?? null, peekEdge: this.peekEdge };
  }

  mouseLeftDown = false;
  mouseRightDown = false;
  mouseMiddleDown = false;
  mouseDownAt: Record<'left' | 'right' | 'middle', number> = {
    left: 0,
    right: 0,
    middle: 0,
  };
  lastMouseClickAt = -10000;
  lastMouseMoveAt = -10000;
  lastMouseNY = 0.5;
  lastCursorEyeAt = -10000;
  // Cursor & 100% live eye tracking + 2.5D head turn
  cursorRelX = 0.5;
  cursorRelY = 0.5;
  hasPointerPosition = false;
  cursorOverCat = false;
  curiousSpring = new Spring(0, 3.8, 0.72);
  crossSpring = new Spring(0, 1.9, 0.86);
  scruffSpring = new Spring(0, 5.0, 0.72);
  scruffSwingSpring = new Spring(0, 2.9, 0.24);
  peekSpring = new Spring(0, 4.4, 0.72);
  peekHoverSpring = new Spring(0, 5.8, 0.74);
  // Alive cat emotional state machine: curious (laser-pointer eyes), sleepy loaf (Zzz), idle fidgets, cross (airplane ears + tail desk-thump!)
  lastInputAt = this.clock.now();
  asleep = false;
  sleepAmount = 0;
  wakeAt = -10000;
  pointerSamples: Array<{ t: number; dist: number }> = [];
  lastPointerSampleX: number | null = null;
  lastPointerSampleY: number | null = null;
  lastPointerSampleAt = -10000;
  curiousUntil = -10000;
  curiousAmount = 0;
  annoy = 0;
  lastPokeAt = -10000;
  isCross = false;
  crossSince = -10000;
  crossAmount = 0;
  crossHuffDir: -1 | 1 = -1;
  idleAct: IdleFidget | null = null;
  nextIdleActAt = this.clock.now() + 4500;
  // New rich idle vignettes (doze nod-off, yawn, stretch, groom face-wash, biscuit knead)
  dozeLidClose = 0;
  dozeNod = 0;
  dozeJoltFired = false;
  yawnAmount = 0;
  stretchAmount = 0;
  groomAmount = 0;
  groomLickAmount = 0;
  groomEarPressLeft = 0;
  groomEarPressRight = 0;
  groomSparkleSpawned = false;
  kneadAmount = 0;
  kneadPhase = 0;
  hadHeartyPet = false;
  petEndedAt = -10000;
  yawnDoneThisIdle = false;
  dozeDoneThisIdle = false;

  // New interactive states: scruffed drag + body-zone boop / chin scratch / tail poke
  isDragging = false;
  scruffDemoUntil = -10000;
  scruffAmount = 0;
  scruffSwing = 0;
  scruffDragVelX = 0;
  dizzyUntil = -10000;
  dizzyAmount = 0;
  lastDizzySfxAt = -10000;
  scruffShakeXDir: -1 | 0 | 1 = 0;
  scruffShakeXOpp = 0;
  scruffShakeXTimes: number[] = [];
  scruffShakeYDir: -1 | 0 | 1 = 0;
  scruffShakeYOpp = 0;
  scruffShakeYTimes: number[] = [];
  scruffShakeLastAt = -10000;
  boopStartAt = -10000;
  boopUntil = -10000;
  boopAmount = 0;
  boopCrossEye = 0;
  boopSneezeFired = false;
  chinScratchEnergy = 0;
  chinAmount = 0;
  nextHeartAt = 0;
  tailGlanceUntil = -10000;
  tailGlanceAmount = 0;
  tailPokeTimes: number[] = [];
  tailLastPokeAt = -10000;
  tailYowlStartAt = -10000;
  tailYowlAmount = 0;
  tailYowlWidth = 1;
  // Screen-edge peek mode (cat hides keyboard & torso off-edge, peeking ONLY its head & gripping paws!)
  peekEdge: PeekEdge = 'none';
  peekPreviewEdge: PeekEdge = 'none';
  peekVisualEdge: 'left' | 'right' = 'left';
  peekAmount = 0;
  peekHover = 0;
  lastPetCursorX: number | null = null;
  lastPetCursorY: number | null = null;
  petAnchorX: number | null = null;
  petAnchorY: number | null = null;
  petStrokeDirX = 0;
  petStrokeDirY = 0;
  petStrokeTravel = 0;
  petReverseTravel = 0;
  petStrokeCount = 0;
  lastPetMoveAt = -10000;
  petEnergy = 0;
  squintAmount = 0;
  recentKeyTimes: number[] = [];
  typingEnergy = 0;
  lastAnyKeyAt = -10000;

  lastSpacePaw: 'left' | 'right' = 'left';
  heldKeys = new Map<
    number,
    { side: 'left' | 'right'; specId: string; x: number; y: number; at: number }
  >();
  catTailHeldAt = new Map<number, number>();
  /** Gamepad third hand: the tail is on a gamepad control (moved from the engine in B4b, name unchanged). */
  gpTailWasActive = false;
  gpTailLastTargetKey = '';

  public setEyeGazeMode(mode: 'screen' | 'window'): void {
    this.eyeGazeMode = mode === 'window' ? 'window' : 'screen';
  }

  pokeAnnoy(amount: number, now: number): void {
    if (this.port.isSprite() || this.privacyMode) return;
    this.annoy = Math.max(0, Math.min(1, this.annoy + amount));
    this.lastPokeAt = now;
  }

  wakeCat(
    now = this.clock.now(),
    mode: 'gentle' | 'abrupt' = 'gentle',
    highActivity = true,
  ): void {
    const wasAsleep = this.asleep;
    const recentlyWoken = wasAsleep || this.sleepAmount >= 0.45 || now - this.wakeAt < 1200;
    if (highActivity || recentlyWoken) {
      this.fx({ type: 'pace', level: 'action', at: now });
    } else {
      this.fx({ type: 'pace', level: 'ambient', at: now });
    }
    if (wasAsleep) {
      this.wakeAt = now;
    }
    this.asleep = false;
    this.lastInputAt = now;
    this.idleAct = null;
    this.scruffDemoUntil = -10000;
    this.yawnDoneThisIdle = false;
    this.dozeDoneThisIdle = false;
    this.nextIdleActAt = now + 4200 + this.rng.next() * 4200;

    if (
      mode === 'abrupt' &&
      recentlyWoken &&
      !this.port.isSprite() &&
      !this.privacyMode &&
      this.petEnergy < 0.15 &&
      !this.isCross
    ) {
      // Grumpy wake-up ("起床气"): ~3.2s airplane ears + 3-beat tail desk-thump when rudely jolted from sleep!
      this.isCross = true;
      this.crossSince = now;
      this.crossHuffDir = this.cursorRelX >= 0.5 ? -1 : 1;
      this.fx({ type: 'tailThumpStart' });
      this.curiousUntil = -10000;
      this.annoy = Math.max(this.annoy, 0.44);
      this.lastPokeAt = now - 1200;
      this.wakeAt = -10000;
    }
  }

  recordPointerSpeed(nx: number, ny: number, now: number): void {
    if (this.port.isSprite() || this.privacyMode) return;
    const gapMs = now - this.lastPointerSampleAt;
    if (
      this.lastPointerSampleX !== null &&
      this.lastPointerSampleY !== null &&
      gapMs > 0 &&
      gapMs <= 140
    ) {
      const dist = Math.hypot(nx - this.lastPointerSampleX, ny - this.lastPointerSampleY);
      if (dist > 0.0015 && dist < 0.45) {
        this.pointerSamples.push({ t: now, dist });
      }
    }
    this.lastPointerSampleX = nx;
    this.lastPointerSampleY = ny;
    this.lastPointerSampleAt = now;
  }

  /** Dedicated pointer-speed feed (e.g., full-window CSS-pixel/1440 space on web preview) for laser-pointer Curious mode. */
  public onPointerSpeedSample(sx: number, sy: number): void {
    const now = this.clock.now();
    this.recordPointerSpeed(sx, sy, now);
  }

  /** Interactive demo trigger: immediately shows laser-pointer curious big round pupils & perked ears! */
  public triggerCuriousDemo(durationMs = CURIOUS_DEFAULT_MS): void {
    const now = this.clock.now();
    this.wakeCat(now, 'gentle');
    this.wakeAt = -10000;
    this.isCross = false;
    this.annoy = 0;
    this.curiousUntil = now + durationMs;
    this.curiousSpring.kick(2.4);
    this.fx({ type: 'springKick', spring: 'earPerk', impulse: 2.2 });
  }

  /** Interactive demo trigger: immediately shows airplane ears + 3-beat grumpy tail desk-thump! */
  public triggerCrossDemo(): void {
    const now = this.clock.now();
    if (this.port.isSprite()) {
      this.wakeCat(now, 'gentle');
      this.petEnergy = 0;
      this.fx({ type: 'springKick', spring: 'squash', impulse: -1.5 });
      this.fx({ type: 'spriteCue', cue: 'privacyTyping' });
      this.fx({ type: 'pace', level: 'action', at: now });
      return;
    }
    this.wakeCat(now, 'gentle');
    this.wakeAt = -10000;
    this.curiousUntil = -10000;
    this.idleAct = null;
    this.boopUntil = -10000;
    this.boopAmount = 0;
    this.boopCrossEye = 0;
    this.dizzyUntil = -10000;
    this.dizzyAmount = 0;
    this.petEnergy = 0;
    this.squintAmount = 0;
    this.chinScratchEnergy = 0;
    this.chinAmount = 0;
    this.resetPetStrokes();
    this.annoy = 1.0;
    this.lastPokeAt = now;
    this.isCross = true;
    this.crossSince = now;
    this.crossHuffDir = this.cursorRelX >= 0.5 ? -1 : 1;
    this.fx({ type: 'tailThumpStart' });
    this.crossSpring.kick(2.6);
    this.fx({ type: 'springKick', spring: 'earPerk', impulse: -1.8 });
    this.fx({ type: 'pace', level: 'action', at: now });
  }

  /** Interactive demo trigger: immediately curls into sleepy loaf with floating Zzz! */
  public triggerSleepDemo(): void {
    const now = this.clock.now();
    this.fx({ type: 'pace', level: 'action', at: now });
    this.isCross = false;
    this.annoy = 0;
    this.curiousUntil = -10000;
    this.idleAct = null;
    this.asleep = true;
    this.lastInputAt = now - 90_000;
    this.fx({ type: 'zzzAt', at: now + 400 });
  }

  /** AI Companion trigger: cozy happy squint + soft blush celebration (without requiring cursor hover). */
  public triggerHappyDemo(durationMs = 2600): void {
    const now = this.clock.now();
    this.wakeCat(now, 'gentle');
    this.wakeAt = -10000;
    this.isCross = false;
    this.annoy = 0;
    this.curiousUntil = -10000;
    this.petEnergy = Math.max(this.petEnergy, Math.min(3.5, 0.8 + durationMs / 1000));
  }

  /** 拍板 11 (P1/B5): happy tail wag (AI companion / MCP action `wag`); tail-less avatars sway the body. */
  readonly wag = new WagState();
  public triggerWagDemo(durationMs = WAG_DEFAULT_MS): void {
    // 大肥鱼 (sprite avatar) is replicated as-is in P1: `wag` stays a no-op for it (its tail look is P2/B6).
    if (this.privacyMode || this.port.isSprite()) return;
    const now = this.clock.now();
    this.wakeCat(now, 'gentle');
    this.wakeAt = -10000;
    this.wag.start(now, durationMs);
  }

  /** AI Companion trigger: gently wakes up the cat from sleep and clears transient expressions. */
  public triggerWakeDemo(): void {
    const now = this.clock.now();
    this.wakeCat(now, 'gentle');
    this.wakeAt = -10000;
    this.isCross = false;
    this.annoy = 0;
    this.curiousUntil = -10000;
    this.idleAct = null;
    this.boopUntil = -10000;
    this.boopAmount = 0;
    this.boopCrossEye = 0;
    this.dizzyUntil = -10000;
    this.dizzyAmount = 0;
    this.petEnergy = 0;
    this.squintAmount = 0;
    this.chinScratchEnergy = 0;
    this.chinAmount = 0;
    this.tailYowlStartAt = -10000;
    this.tailYowlAmount = 0;
    this.tailYowlWidth = 1;
    this.fx({ type: 'pace', level: 'action', at: now });
  }

  startIdleVignette(kind: IdleFidget['kind'], dur: number, side: -1 | 1 = this.rng.next() < 0.5 ? -1 : 1): void {
    const now = this.clock.now();
    this.wakeCat(now, 'gentle');
    this.wakeAt = -10000;
    this.isCross = false;
    this.annoy = 0;
    this.curiousUntil = -10000;
    this.boopUntil = -10000;
    this.chinScratchEnergy = 0;
    this.dozeJoltFired = false;
    this.groomSparkleSpawned = false;
    this.kneadPhase = 0;
    this.idleAct = { kind, t0: now, dur, side };
    this.nextIdleActAt = now + dur + 3600 + this.rng.next() * 4000;
    this.fx({ type: 'pace', level: 'action', at: now });
  }

  /** Interactive demo trigger: pre-sleep nodding off ("点头钓鱼") with sudden wake-up jolt! */
  public triggerDozeDemo(): void {
    this.startIdleVignette('doze', 3500);
  }

  /** Interactive demo trigger: big cozy feline yawn ("打哈欠") with round pink mouth & tongue! */
  public triggerYawnDemo(): void {
    this.startIdleVignette('yawn', 2500);
  }

  /** Interactive demo trigger: big satisfying keyboard stretch ("伸懒腰")! */
  public triggerStretchDemo(): void {
    this.startIdleVignette('stretch', 2700);
  }

  /** Interactive demo trigger: lick paw + wipe face & press ear ("舔爪洗脸")! */
  public triggerGroomDemo(): void {
    this.startIdleVignette('groom', 3400);
  }

  /** Interactive demo trigger: rhythmic alternating paw kneading ("键盘踩奶")! */
  public triggerKneadDemo(): void {
    this.startIdleVignette('knead', 4000);
  }

  /** Interactive demo trigger: lifted by the scruff with dangling swinging paws + bouncy landing! */
  public triggerScruffDemo(durationMs = 2600): void {
    const now = this.clock.now();
    this.wakeCat(now, 'gentle');
    this.wakeAt = -10000;
    this.isCross = false;
    this.annoy = 0;
    this.idleAct = null;
    this.curiousUntil = -10000;
    this.scruffDemoUntil = now + durationMs;
    this.scruffSpring.kick(2.8);
    this.scruffSwingSpring.kick(4.2);
    this.fx({ type: 'pace', level: 'action', at: now });
  }

  /** Interactive dizzy trigger: spinning spiral eyes + orbiting golden stars + wobbly head! */
  public triggerDizzyDemo(durationMs = 3800): void {
    if (this.port.isSprite() || this.privacyMode) return;
    const now = this.clock.now();
    this.wakeCat(now, 'gentle');
    this.wakeAt = -10000;
    this.isCross = false;
    this.annoy = 0;
    this.idleAct = null;
    this.curiousUntil = -10000;
    this.boopUntil = -10000;
    this.boopAmount = 0;
    this.boopCrossEye = 0;
    this.petEnergy = 0;
    this.squintAmount = 0;
    this.chinScratchEnergy = 0;
    this.chinAmount = 0;
    this.yawnAmount = 0;
    this.tailYowlStartAt = -10000;
    this.tailYowlAmount = 0;
    this.tailYowlWidth = 1;
    this.stretchAmount = 0;
    this.groomAmount = 0;
    this.kneadAmount = 0;
    this.resetPetStrokes();
    this.dizzyUntil = Math.max(this.dizzyUntil, now + durationMs);
    this.fx({ type: 'springKick', spring: 'headTilt', impulse: (this.rng.next() < 0.5 ? -1 : 1) * 1.45 });
    this.fx({ type: 'earTwitch', side: 'left', amount: 1 });
    this.fx({ type: 'earTwitch', side: 'right', amount: 1 });
    if (now - this.lastDizzySfxAt > 2400) {
      this.lastDizzySfxAt = now;
      this.fx({ type: 'sfx', cue: 'dizzy' });
    }
    this.fx({ type: 'pace', level: 'action', at: now });
  }

  /** Interactive demo trigger: nose boop -> adorable cross-eyed stare + tiny kitten sneeze! */
  public triggerBoopDemo(): void {
    if (this.privacyMode) return;
    if (this.port.isSprite()) {
      this.triggerHappyDemo(1200);
      this.fx({ type: 'springKick', spring: 'squash', impulse: -1.3 });
      return;
    }
    const now = this.clock.now();
    this.wakeCat(now, 'gentle');
    this.wakeAt = -10000;
    this.isCross = false;
    this.annoy = 0;
    this.idleAct = null;
    this.curiousUntil = -10000;
    // Immediately clear petting / chin-scratch / squint / dizzy so cross-eyes are always wide open & crisp!
    this.petEnergy = 0;
    this.squintAmount = 0;
    this.chinScratchEnergy = 0;
    this.chinAmount = 0;
    this.dizzyUntil = -10000;
    this.dizzyAmount = 0;
    this.yawnAmount = 0;
    this.tailYowlStartAt = -10000;
    this.tailYowlAmount = 0;
    this.tailYowlWidth = 1;
    this.stretchAmount = 0;
    this.groomAmount = 0;
    this.kneadAmount = 0;
    this.resetPetStrokes();
    this.boopStartAt = now;
    this.boopUntil = now + 1650;
    this.boopSneezeFired = false;
    this.fx({ type: 'springKick', spring: 'squash', impulse: -1.5 });
    this.fx({ type: 'springKick', spring: 'headTilt', impulse: (this.rng.next() < 0.5 ? -1 : 1) * 1.15 });
    this.fx({ type: 'earTwitch', side: 'left', amount: 1 });
    this.fx({ type: 'earTwitch', side: 'right', amount: 1 });
    this.fx({ type: 'sfx', cue: 'boopSneeze' });
    this.fx({ type: 'pace', level: 'action', at: now });
  }

  /** Interactive demo trigger: blissful chin scratch with lifted chin, hearts & warm deeper purr! */
  public triggerChinScratchDemo(durationMs = 2800): void {
    if (this.privacyMode) return;
    if (this.port.isSprite()) {
      this.triggerHappyDemo(durationMs);
      return;
    }
    const now = this.clock.now();
    this.wakeCat(now, 'gentle');
    this.wakeAt = -10000;
    this.isCross = false;
    this.annoy = 0;
    this.idleAct = null;
    this.curiousUntil = -10000;
    this.chinScratchEnergy = Math.max(this.chinScratchEnergy, Math.min(3.5, 0.9 + durationMs / 1100));
    this.nextHeartAt = Math.min(this.nextHeartAt, now + 80);
    this.fx({ type: 'pace', level: 'action', at: now });
  }

  /** Interactive demo trigger: poke tail -> instant recoil tuck + suspicious side-eye (3x within 6s = grumpy!) */
  public triggerTailPokeDemo(): void {
    if (this.port.isSprite() || this.privacyMode) return;
    const now = this.clock.now();
    this.wakeCat(now, 'gentle');
    this.wakeAt = -10000;
    this.idleAct = null;
    this.curiousUntil = -10000;
    this.tailPokeTimes = this.tailPokeTimes.filter((t) => now - t < 6000);
    if (this.tailPokeTimes.length === 0 || this.tailRecoilSpring.x < 0.25) {
      this.tailLastPokePts = this.port.tailCurve().map((p) => ({ x: p.x, y: p.y }));
    }
    this.tailLastPokeAt = now;
    this.tailPokeTimes.push(now);
    this.tailRecoilSpring.kick(5.2);
    this.tailGlanceUntil = now + 1550;
    this.fx({ type: 'earTwitch', side: 'right', amount: 1 });
    this.fx({ type: 'springKick', spring: 'squash', impulse: -0.9 });
    const tailCurve = this.port.tailCurve();
    const tip = tailCurve[tailCurve.length - 1] ?? {
      x: this.port.scene.catCenterX + 110,
      y: this.port.scene.catBaseY - 40,
    };
    this.fx({ type: 'fxSpawn', particle: {
      kind: 'sparkle',
      x: tip.x,
      y: tip.y - 8,
      vx: 14,
      vy: -26,
      size: 10,
      createdAt: now,
      lifetime: 420,
    } });
    if (this.tailPokeTimes.length >= 3) {
      this.tailPokeTimes = [];
      this.tailYowlStartAt = now;
      this.fx({ type: 'sfx', cue: 'tailFlick', escalated: true, onYowlStart: () => {
        const ts = this.clock.now();
        this.tailYowlStartAt = ts;
        this.fx({ type: 'pace', level: 'action', at: ts });
      } });
      this.triggerCrossDemo();
    } else {
      this.fx({ type: 'sfx', cue: 'tailFlick', escalated: false });
    }
    this.fx({ type: 'pace', level: 'action', at: now });
  }

  // ---- Flexible spine coordinate system (exact match to measured 0.3s -> 2.2s shear!) ----

  resetPetStrokes(): void {
    this.lastPetCursorX = null;
    this.lastPetCursorY = null;
    this.petAnchorX = null;
    this.petAnchorY = null;
    this.petStrokeDirX = 0;
    this.petStrokeDirY = 0;
    this.petStrokeTravel = 0;
    this.petReverseTravel = 0;
    this.petStrokeCount = 0;
  }

  public onWindowCursor(relX: number, relY: number, overCat: boolean, input: 'pointer' | 'touch' = 'pointer'): void {
    const now = this.clock.now();
    const cursorDelta = Math.hypot(relX - this.cursorRelX, relY - this.cursorRelY);
    const hasPointerPosition = input === 'pointer';
    const effectiveOverCat =
      overCat || (hasPointerPosition && this.port.nearSpritePeekHead(relX, relY));
    if (
      relX !== this.cursorRelX ||
      relY !== this.cursorRelY ||
      effectiveOverCat !== this.cursorOverCat ||
      hasPointerPosition !== this.hasPointerPosition
    ) {
      // Ambient cursor gaze runs at ~23 FPS instead of forcing 60-120 FPS redraws;
      // while deeply asleep with eyes closed and cursor outside the cat, skip waking entirely.
      if (!(this.asleep && this.sleepAmount > 0.92 && !effectiveOverCat)) {
        this.fx({ type: 'pace', level: 'ambient', at: now });
      }
      if (cursorDelta > 0.0015) {
        this.lastCursorEyeAt = now;
      }
    }
    this.hasPointerPosition = hasPointerPosition;
    this.cursorRelX = relX;
    this.cursorRelY = relY;
    this.cursorOverCat = effectiveOverCat;

    if (effectiveOverCat && !this.mouseLeftDown && !this.mouseRightDown && now >= this.boopUntil) {
      const now = this.clock.now();
      const px = relX * this.port.scene.logicalW;
      const py = relY * this.port.scene.logicalH;
      if (this.lastPetCursorX !== null && this.lastPetCursorY !== null) {
        const dx = px - this.lastPetCursorX;
        const dy = py - this.lastPetCursorY;
        const dist = Math.hypot(dx, dy);
        if (dist > 1.5 && dist < 80) {
          this.lastPetMoveAt = now;
          const MIN_STROKE_PX = 14;
          const REQUIRED_STROKES = 2;

          if (this.petAnchorX === null || this.petAnchorY === null) {
            this.petAnchorX = this.lastPetCursorX;
            this.petAnchorY = this.lastPetCursorY;
          }

          if (this.petStrokeDirX === 0 && this.petStrokeDirY === 0) {
            const vx = px - this.petAnchorX;
            const vy = py - this.petAnchorY;
            const segLen = Math.hypot(vx, vy);
            if (segLen >= MIN_STROKE_PX) {
              this.petStrokeDirX = vx / segLen;
              this.petStrokeDirY = vy / segLen;
              this.petStrokeTravel = segLen;
              this.petReverseTravel = 0;
            }
          } else {
            const ux = dx / dist;
            const uy = dy / dist;
            const dot = ux * this.petStrokeDirX + uy * this.petStrokeDirY;
            if (dot >= 0.35) {
              // Continuing along the same straight pass across the cat
              this.petStrokeTravel += dist;
              this.petReverseTravel = Math.max(0, this.petReverseTravel - dist * 0.5);
            } else {
              // Reversing or curving (back-and-forth petting / circular rub)
              this.petReverseTravel += dist;
              if (this.petStrokeTravel >= MIN_STROKE_PX && this.petReverseTravel >= MIN_STROKE_PX) {
                this.petStrokeCount += 1;
                this.petStrokeDirX = ux;
                this.petStrokeDirY = uy;
                this.petStrokeTravel = this.petReverseTravel;
                this.petReverseTravel = 0;
                this.petAnchorX = this.lastPetCursorX;
                this.petAnchorY = this.lastPetCursorY;
              }
            }
          }

          // Only unlock petting energy & purring after intentional back-and-forth / circular strokes (Fixes #13)
          if (this.petStrokeCount >= REQUIRED_STROKES) {
            const zone = this.port.hitTestZone(px, py);
            if (zone === 'chin') {
              this.chinScratchEnergy = Math.min(1.4, this.chinScratchEnergy + dist * 0.018);
              this.nextHeartAt = Math.min(this.nextHeartAt, now + 180);
              this.fx({ type: 'interactionSync', event: { kind: 'pet', zone: 'chin' } });
            } else {
              this.petEnergy = Math.min(1, this.petEnergy + dist * 0.015);
              if (this.petEnergy > 0.55) {
                this.hadHeartyPet = true;
              }
              this.fx({ type: 'interactionSync', event: { kind: 'pet', zone: 'head' } });
            }
            this.wakeCat(now, 'gentle');
            this.wakeAt = -10000;
            this.isCross = false;
            this.annoy = 0;
          }
        }
      } else {
        this.petAnchorX = px;
        this.petAnchorY = py;
      }
      this.lastPetCursorX = px;
      this.lastPetCursorY = py;
    } else {
      this.resetPetStrokes();
    }
  }

  // ---- Keyboard projection ----

  // ───────────── moved from inside KuroCatEngine.update() (P1/B4a) ─────────────

  /** Lost-MouseUp (10s) / lost-KeyUp (15s) fallbacks and stale pet-stroke reset (was update §0). */
  stepInputSafety(now: number): void {
    // Cross-platform lost-MouseUp safety fallback (Fixes #4 on macOS/Linux/web; Windows also reconciles via GetAsyncKeyState)
    const MOUSE_STUCK_FALLBACK_MS = 10_000;
    const lastMouseActivity = Math.max(this.lastMouseMoveAt, this.lastMouseClickAt);
    if (
      this.mouseLeftDown &&
      now - Math.max(lastMouseActivity, this.mouseDownAt.left) > MOUSE_STUCK_FALLBACK_MS
    ) {
      this.mouseLeftDown = false;
      this.mouseDownAt.left = 0;
    }
    if (
      this.mouseRightDown &&
      now - Math.max(lastMouseActivity, this.mouseDownAt.right) > MOUSE_STUCK_FALLBACK_MS
    ) {
      this.mouseRightDown = false;
      this.mouseDownAt.right = 0;
    }
    if (
      this.mouseMiddleDown &&
      now - Math.max(lastMouseActivity, this.mouseDownAt.middle) > MOUSE_STUCK_FALLBACK_MS
    ) {
      this.mouseMiddleDown = false;
      this.mouseDownAt.middle = 0;
    }

    // Cross-platform lost-KeyUp safety fallback (Fixes #3)
    const KEY_HOLD_STALE_MS = 15_000;
    for (const [vk, held] of this.heldKeys) {
      if (now - held.at > KEY_HOLD_STALE_MS) {
        this.heldKeys.delete(vk);
        this.fx({ type: 'keyVisualRelease', specId: held.specId });
      }
    }
    for (const [vk, heldAt] of this.catTailHeldAt) {
      if (now - heldAt > KEY_HOLD_STALE_MS) {
        this.catTailHeldAt.delete(vk);
        this.tailHold.heldVks.delete(vk);
        if (this.tailHold.heldVks.size === 0) {
          this.tailHold.releaseAt = now;
        }
      }
    }

    if (this.petStrokeCount > 0 && now - this.lastPetMoveAt > 2200) {
      this.resetPetStrokes();
    }
  }

  /** Typing energy, §1 mood state machine (peek, scruff, dizzy, boop, chin, tail glance/yowl, treat, sleep,
   *  curious, annoy→cross, hearty-pet knead, idle vignettes) and the vignette envelopes (was update §1). */
  step(dt: number, now: number): BrainFrame {
    if (this.privacyMode) this.wag.stop();
    this.wag.step(now);
    while (this.recentKeyTimes.length > 0 && now - this.recentKeyTimes[0] > 950) {
      this.recentKeyTimes.shift();
    }
    const targetTypingEnergy = Math.min(1, this.recentKeyTimes.length / 7);
    this.typingEnergy += (targetTypingEnergy - this.typingEnergy) * (1 - Math.exp(-9 * dt));

    const isTypingRecently =
      now - this.lastAnyKeyAt < 650 ||
      this.heldKeys.size > 0 ||
      this.tailHold.heldVks.size > 0;
    const isCatMode = !this.port.isSprite();

    // 1) Alive cat emotional states: sleep (loaf + Zzz), curious (laser-pointer eyes), annoy -> cross (airplane ears + tail desk-thump),
    //    rich idle vignettes (doze, yawn, stretch, groom, knead), scruffed drag, boop, chin scratch & tail poke!
    const previewWanted = !this.privacyMode && this.peekPreviewEdge !== 'none';
    const scruffWanted = isCatMode && !this.privacyMode && !previewWanted && (this.isDragging || now < this.scruffDemoUntil);
    const peekWanted = !this.privacyMode && (previewWanted || (this.peekEdge !== 'none' && !scruffWanted));
    const peekGoal = previewWanted ? 0.90 : peekWanted ? 1.0 : 0.0;
    this.peekAmount = Math.max(0, Math.min(1.06, this.peekSpring.step(peekGoal, dt)));
    const peekClamped = Math.min(1, this.peekAmount);
    const peekHoverWanted = (peekWanted && this.cursorOverCat) || previewWanted ? 1 : 0;
    this.peekHover = Math.max(0, Math.min(1, this.peekHoverSpring.step(peekHoverWanted, dt)));
    this.port.syncPeekPose();
    const wasScruffDemo = !this.isDragging && this.scruffDemoUntil > 0 && now >= this.scruffDemoUntil;
    if (wasScruffDemo) {
      this.scruffDemoUntil = -10000;
      if (this.scruffAmount > 0.25) {
        this.onScruffLand(now);
      }
    }
    this.scruffAmount = Math.max(0, Math.min(1.12, this.scruffSpring.step(scruffWanted ? 1 : 0, dt)));
    const scruffClamped = Math.min(1, this.scruffAmount);
    const scruffTargetSwing = scruffWanted
      ? Math.max(-2.0, Math.min(2.0, -this.scruffDragVelX * 1.05 + Math.sin(this.port.elapsed() * 3.9) * (now < this.scruffDemoUntil ? 1.05 : 0.44)))
      : 0;
    this.scruffSwing = Math.max(-2.2, Math.min(2.2, this.scruffSwingSpring.step(scruffTargetSwing, dt)));
    this.scruffDragVelX *= Math.exp(-5.5 * dt);

    // Scruff-shake dizzy state (spinning spiral eyes + drunken sway + orbiting stars + recovery head-shake!)
    const dizzyActive = isCatMode && !this.privacyMode && now < this.dizzyUntil;
    this.dizzyAmount += ((dizzyActive ? 1 : 0) - this.dizzyAmount) * (1 - Math.exp(-(dizzyActive ? 14 : 5.5) * dt));
    if (this.dizzyAmount < 0.004 && !dizzyActive) this.dizzyAmount = 0;
    if (this.dizzyAmount > 0.004) {
      this.dizzyPhase = (this.dizzyPhase + dt * (7.2 + this.dizzyAmount * 3.6 + Math.abs(this.scruffSwing) * 2.1)) % (Math.PI * 2);
      this.dizzyWobblePhase = (this.dizzyWobblePhase + dt * 4.4) % (Math.PI * 2);
      this.dizzyStarPhase = (this.dizzyStarPhase + dt * 3.4) % (Math.PI * 2);
    }

    // Nose Boop cross-eyed recoil + tiny kitten sneeze puff
    const boopActive = isCatMode && !this.privacyMode && !scruffWanted && now < this.boopUntil;
    const boopElapsed = boopActive ? (now - this.boopStartAt) / 1000 : -1;
    const targetBoop = boopActive ? 1 : 0;
    this.boopAmount += (targetBoop - this.boopAmount) * (1 - Math.exp(-(boopActive ? 18 : 8) * dt));
    if (this.boopAmount < 0.004 && !boopActive) this.boopAmount = 0;
    this.boopCrossEye =
      boopActive && boopElapsed >= 0 && boopElapsed < 1.62
        ? Math.sin(Math.min(1, boopElapsed / 0.08) * (Math.PI * 0.5)) * (1 - Math.max(0, (boopElapsed - 1.18) / 0.44))
        : 0;
    if (boopActive && boopElapsed >= 0.42 && !this.boopSneezeFired) {
      this.boopSneezeFired = true;
      this.fx({ type: 'springKick', spring: 'squash', impulse: 2.6 });
      const headPt = this.port.spinePoint(0.24, 0);
      for (const s of [-1, 0, 1] as const) {
        this.fx({ type: 'fxSpawn', particle: {
          kind: 'sneeze',
          x: headPt.x + this.port.faceTurnX() * 0.7 + s * 7,
          y: headPt.y + 14,
          vx: s * 46 + (this.rng.next() - 0.5) * 14,
          vy: 12 + this.rng.next() * 14,
          size: 7.5 - Math.abs(s) * 1.4,
          createdAt: now,
          lifetime: 380,
        } });
      }
    }
    this.boopShake =
      boopActive && boopElapsed >= 0.42 && boopElapsed < 0.84
        ? Math.sin((boopElapsed - 0.42) * 44) * 0.20 * (1 - (boopElapsed - 0.42) / 0.42)
        : 0;

    // Chin scratch energy + warm floating hearts
    this.chinScratchEnergy = Math.max(
      0,
      this.chinScratchEnergy - dt * (this.cursorOverCat ? 0.20 : 0.95),
    );
    const chinActive = isCatMode && !this.privacyMode && !this.isCross && !scruffWanted && this.chinScratchEnergy > 0.22;
    this.chinAmount += ((chinActive ? 1 : 0) - this.chinAmount) * (1 - Math.exp(-10 * dt));
    if (this.chinAmount < 0.004 && !chinActive) this.chinAmount = 0;
    if (chinActive && this.chinAmount > 0.42 && now >= this.nextHeartAt) {
      this.nextHeartAt = now + 440 + this.rng.next() * 240;
      const headPt = this.port.spinePoint(0.24, 0);
      const side = this.rng.next() < 0.5 ? -1 : 1;
      this.fx({ type: 'fxSpawn', particle: {
        kind: 'heart',
        x: headPt.x + side * (36 + this.rng.next() * 14),
        y: headPt.y + 4 + this.rng.next() * 10,
        vx: side * 8,
        vy: -32 - this.rng.next() * 12,
        size: 12 + this.rng.next() * 3,
        createdAt: now,
        lifetime: 1450,
      } });
    }

    // Tail poke recoil + suspicious side glance + synced "老吴~" angry yowl mouth envelope
    this.tailRecoil = Math.max(0, Math.min(1.2, this.tailRecoilSpring.step(0, dt)));
    const tailGlanceNow = isCatMode && !this.privacyMode && !this.isCross && !scruffWanted && now < this.tailGlanceUntil;
    this.tailGlanceAmount += ((tailGlanceNow ? 1 : 0) - this.tailGlanceAmount) * (1 - Math.exp(-12 * dt));
    if (this.tailGlanceAmount < 0.004 && !tailGlanceNow) this.tailGlanceAmount = 0;
    const tailYowlSample =
      isCatMode && !this.privacyMode && !scruffWanted && !boopActive && !dizzyActive
        ? sampleTailYowlMouth((now - this.tailYowlStartAt) / 1000)
        : { open: 0, width: 1 };
    this.tailYowlAmount += (tailYowlSample.open - this.tailYowlAmount) * (1 - Math.exp(-38 * dt));
    if (this.tailYowlAmount < 0.004 && tailYowlSample.open <= 0) this.tailYowlAmount = 0;
    this.tailYowlWidth += (tailYowlSample.width - this.tailYowlWidth) * (1 - Math.exp(-28 * dt));

    // Interactive "喂猫条" (Churu squeeze-tube treat) 2D state machine
    this.updateTreatState2D(dt, now);

    const sleepAfterMs = sleepAfterMsFor(this.port.isEmbedded());
    const idleMs = now - this.lastInputAt;
    const blockingSleep =
      scruffWanted ||
      dizzyActive ||
      peekWanted ||
      boopActive ||
      chinActive ||
      this.treatActive ||
      this.petEnergy >= 0.15 ||
      this.port.trackpadTouching() ||
      (this.idleAct !== null && ['doze', 'yawn', 'stretch', 'groom', 'knead'].includes(this.idleAct.kind));
    if (isCatMode && !this.privacyMode && !this.asleep && !blockingSleep && idleMs > sleepAfterMs) {
      this.asleep = true;
      this.isCross = false;
      this.idleAct = null;
      this.fx({ type: 'zzzAt', at: now + 900 });
    }
    const wantSleep = isCatMode && this.asleep && !this.privacyMode && !scruffWanted ? 1 : 0;
    this.sleepAmount += (wantSleep - this.sleepAmount) * (1 - Math.exp(-(wantSleep ? 1.5 : 6.5) * dt));
    if (this.sleepAmount < 0.002 && !wantSleep) this.sleepAmount = 0;

    // Phase-integrated breath & tail drift oscillators: varying frequency smoothly NEVER chirps or jitters after long uptime!
    const breathFreq = 2.1 - this.sleepAmount * 0.95;
    this.breathPhase = (this.breathPhase + dt * breathFreq) % (Math.PI * 2);
    const tailDriftFreq = 0.9 + this.typingEnergy * 1.4 + (this.treatActive ? 2.1 : 0);
    this.tailDriftPhase = (this.tailDriftPhase + dt * tailDriftFreq) % (Math.PI * 2);

    // Fast pointer speed over last 220ms triggers Curious (laser-pointer big round eyes!)
    // Never false-trigger Curious while grumpy (isCross), scruffed, booped or actively typing!
    while (this.pointerSamples.length > 0 && now - this.pointerSamples[0].t > 220) {
      this.pointerSamples.shift();
    }
    const pointerSpeed =
      this.pointerSamples.reduce((acc, s) => acc + s.dist, 0) / 0.22;
    const canTriggerCurious =
      isCatMode &&
      !this.asleep &&
      !this.privacyMode &&
      !this.isCross &&
      !scruffWanted &&
      !boopActive &&
      !chinActive &&
      now - this.lastAnyKeyAt > 900;
    if (canTriggerCurious && this.pointerSamples.length >= 4 && pointerSpeed > 0.92) {
      this.curiousUntil = Math.max(this.curiousUntil, now + 2200);
    }
    const curiousNow =
      isCatMode &&
      !this.asleep &&
      !this.privacyMode &&
      !this.isCross &&
      !scruffWanted &&
      !boopActive &&
      (now < this.curiousUntil || (this.treatActive && (this.treatPhase === 'tracking' || this.treatPhase === 'approach')));
    this.curiousAmount = Math.max(0, Math.min(1.2, this.curiousSpring.step(curiousNow ? 1 : 0, dt)));
    const curiousClamped = Math.min(1, this.curiousAmount);

    // Annoyance accumulates from sustained furious typing (>8.5 CPS) or key mashing (in onKeyDown), cools down after 2.2s quiet
    if (isCatMode && !this.privacyMode && !this.asleep && !scruffWanted) {
      const cps = this.recentKeyTimes.length / 0.95;
      if (cps > 8.5) {
        this.pokeAnnoy((cps - 8.5) * 0.055 * dt, now);
      } else if (this.isCross && now - this.lastAnyKeyAt < 900 && this.recentKeyTimes.length >= 4) {
        // Keep grumpy mood alive while user continues typing continuously
        this.lastPokeAt = now;
      }
      if (now - this.lastPokeAt > 2200) {
        this.annoy = Math.max(0, this.annoy - 0.15 * dt);
      }
      if (!this.isCross && this.annoy >= 0.62) {
        this.isCross = true;
        this.crossSince = now;
        this.crossHuffDir = this.cursorRelX >= 0.5 ? -1 : 1;
        this.fx({ type: 'tailThumpStart' });
        this.curiousUntil = -10000;
        this.idleAct = null;
      } else if (this.isCross && this.annoy < 0.26 && now - this.crossSince > 3200) {
        this.isCross = false;
      }
    } else {
      this.isCross = false;
      this.annoy = Math.max(0, this.annoy - 0.35 * dt);
    }
    // Moving the mouse never cancels grumpy mode; only cooling down naturally (or demo button) clears it
    const crossTarget = this.isCross ? 1 : 0;
    this.crossAmount = Math.max(0, Math.min(1, this.crossSpring.step(crossTarget, dt)));

    // Track hearty petting end -> naturally rewards user with cozy biscuit kneading!
    if (this.hadHeartyPet && this.petEnergy < 0.14 && this.petEndedAt < now - 8000) {
      this.petEndedAt = now;
    }

    // Idle fidgets & feline life vignettes (tilt, ear, slowBlink, look, tail + doze, yawn, stretch, groom, knead!)
    if (this.idleAct && now > this.idleAct.t0 + this.idleAct.dur) {
      this.idleAct = null;
    }
    if (
      isCatMode &&
      !this.idleAct &&
      !this.asleep &&
      !this.privacyMode &&
      !scruffWanted &&
      !peekWanted &&
      !boopActive &&
      !chinActive &&
      !this.treatActive &&
      this.petEnergy < 0.15 &&
      !this.isCross &&
      !curiousNow
    ) {
      const hour = this.clock.wallHour();
      const isLateNight = hour >= 23 || hour < 5;
      const dozeStartMs = this.port.isEmbedded() ? 13_500 : isLateNight ? 16_000 : 20_500;
      const yawnStartMs = this.port.isEmbedded() ? 10_000 : isLateNight ? 11_500 : 14_500;

      if (this.hadHeartyPet && now - this.petEndedAt > 1200 && now - this.petEndedAt < 6000) {
        this.hadHeartyPet = false;
        this.idleAct = { kind: 'knead', t0: now, dur: 3800, side: 1 };
        this.kneadPhase = 0;
        this.nextIdleActAt = now + 5600;
        this.fx({ type: 'pace', level: 'ambient', at: now });
      } else if (!this.dozeDoneThisIdle && idleMs > dozeStartMs && idleMs < sleepAfterMs - 1500) {
        this.dozeDoneThisIdle = true;
        this.dozeJoltFired = false;
        this.idleAct = { kind: 'doze', t0: now, dur: 3500, side: this.rng.next() < 0.5 ? -1 : 1 };
        this.nextIdleActAt = now + 4800;
        this.fx({ type: 'pace', level: 'ambient', at: now });
      } else if (!this.yawnDoneThisIdle && idleMs > yawnStartMs && idleMs < dozeStartMs) {
        this.yawnDoneThisIdle = true;
        this.idleAct = { kind: 'yawn', t0: now, dur: 2500, side: this.rng.next() < 0.5 ? -1 : 1 };
        this.nextIdleActAt = now + 4200;
        this.fx({ type: 'pace', level: 'ambient', at: now });
      } else if (now >= this.nextIdleActAt && idleMs > 2600) {
        const pool: IdleFidget['kind'][] =
          idleMs > 7500
            ? ['tilt', 'ear', 'slowBlink', 'look', 'tail', 'groom', 'groom', 'stretch', 'knead', 'yawn']
            : ['tilt', 'tilt', 'ear', 'slowBlink', 'look', 'tail'];
        const kind = pool[Math.floor(this.rng.next() * pool.length)];
        const durMap: Record<IdleFidget['kind'], number> = {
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
        };
        this.dozeJoltFired = false;
        this.groomSparkleSpawned = false;
        this.kneadPhase = 0;
        this.idleAct = {
          kind,
          t0: now,
          dur: durMap[kind],
          side: this.rng.next() < 0.5 ? -1 : 1,
        };
        this.nextIdleActAt = now + durMap[kind] + 3200 + this.rng.next() * 4400;
        this.fx({ type: 'pace', level: 'ambient', at: now });
      }
    }
    const act = this.idleAct;
    const actU = act ? Math.max(0, Math.min(1, (now - act.t0) / act.dur)) : 0;
    const smoothstep = (a: number, b: number, x: number) => {
      const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const actEnv = act ? smoothstep(0, 0.25, actU) * (1 - smoothstep(0.7, 1, actU)) : 0;

    // Drive rich idle vignette continuous envelopes
    let targetDozeLid = 0;
    let targetDozeNod = 0;
    let targetYawn = 0;
    let targetStretch = 0;
    let targetGroom = 0;
    let targetGroomLick = 0;
    let targetEarPressL = 0;
    let targetEarPressR = 0;
    let targetKnead = 0;
    let groomHeadBob = 0;
    let groomHeadTilt = 0;
    let dozeTilt = 0;

    if (act && act.kind === 'doze') {
      if (actU < 0.54) {
        const p = actU / 0.54;
        // Two sleepy head-dips getting heavier before snapping awake!
        const dipWave = p < 0.42 ? Math.sin((p / 0.42) * Math.PI) * 0.45 : smoothstep(0.38, 1.0, p);
        targetDozeLid = Math.min(0.86, 0.25 + dipWave * 0.65);
        targetDozeNod = dipWave;
        dozeTilt = act.side * 0.14 * dipWave;
      } else {
        if (!this.dozeJoltFired) {
          this.dozeJoltFired = true;
          this.fx({ type: 'springKick', spring: 'squash', impulse: -2.2 });
          this.fx({ type: 'springKick', spring: 'headTilt', impulse: -act.side * 1.6 });
          this.fx({ type: 'springKick', spring: 'earPerk', impulse: 2.6 });
          this.fx({ type: 'earTwitch', side: 'left', amount: 1 });
          this.fx({ type: 'earTwitch', side: 'right', amount: 1 });
        }
        const post = (actU - 0.54) / 0.46;
        // Wide awake startled glance left/right, then soft sleepy blink at end
        targetDozeLid = post > 0.72 ? Math.sin(((post - 0.72) / 0.28) * Math.PI) * 0.75 : 0;
        targetDozeNod = -0.18 * (1 - smoothstep(0, 0.35, post));
        dozeTilt = -act.side * 0.12 * Math.sin(Math.min(1, post / 0.55) * Math.PI);
      }
    } else if (act && act.kind === 'yawn') {
      targetYawn = smoothstep(0.06, 0.34, actU) * (1 - smoothstep(0.68, 0.94, actU));
      if (actU > 0.82 && actU < 0.96) {
        // Cute tiny post-yawn satisfaction shiver
        dozeTilt = Math.sin((actU - 0.82) * 58) * 0.08 * (1 - (actU - 0.82) / 0.14);
      }
    } else if (act && act.kind === 'stretch') {
      targetStretch = smoothstep(0.06, 0.28, actU) * (1 - smoothstep(0.74, 0.96, actU));
    } else if (act && act.kind === 'groom') {
      targetGroom = smoothstep(0.0, 0.14, actU) * (1 - smoothstep(0.86, 1.0, actU));
      if (actU >= 0.12 && actU < 0.44) {
        // 2 rhythmic paw licks
        const lp = ((actU - 0.12) / 0.32) * 2;
        const beat = Math.sin((lp % 1) * Math.PI);
        targetGroomLick = beat;
        groomHeadBob = beat * 0.45;
        groomHeadTilt = act.side * 0.13;
      } else if (actU >= 0.44 && actU < 0.84) {
        // 2 sweeping face-wash wipes pressing the same-side ear softly down!
        const wp = ((actU - 0.44) / 0.40) * 2;
        const frac = wp % 1;
        const earContact = Math.sin(smoothstep(0.18, 0.78, frac) * Math.PI);
        if (act.side < 0) targetEarPressL = earContact;
        else targetEarPressR = earContact;
        groomHeadTilt = act.side * (-0.10 + Math.sin(frac * Math.PI) * 0.18);
      } else if (actU >= 0.84 && !this.groomSparkleSpawned) {
        this.groomSparkleSpawned = true;
        const headPt = this.port.spinePoint(0.24, 0);
        for (const k of [0, 1]) {
          this.fx({ type: 'fxSpawn', particle: {
            kind: 'sparkle',
            x: headPt.x + act.side * (34 + k * 14),
            y: headPt.y - 10 + k * 16,
            vx: act.side * (10 + k * 6),
            vy: -18 - k * 8,
            size: 10 - k * 2,
            createdAt: now,
            lifetime: 640,
          } });
        }
      }
    } else if (act && act.kind === 'knead') {
      targetKnead = smoothstep(0.0, 0.14, actU) * (1 - smoothstep(0.84, 1.0, actU));
      this.kneadPhase += dt * 4.4;
    }

    const vigLerp = 1 - Math.exp(-12 * dt);
    this.dozeLidClose += (targetDozeLid - this.dozeLidClose) * vigLerp;
    this.dozeNod += (targetDozeNod - this.dozeNod) * (1 - Math.exp(-9 * dt));
    this.yawnAmount += (targetYawn - this.yawnAmount) * vigLerp;
    this.stretchAmount += (targetStretch - this.stretchAmount) * (1 - Math.exp(-8 * dt));
    this.groomAmount += (targetGroom - this.groomAmount) * vigLerp;
    this.groomLickAmount += (targetGroomLick - this.groomLickAmount) * (1 - Math.exp(-18 * dt));
    this.groomEarPressLeft += (targetEarPressL - this.groomEarPressLeft) * (1 - Math.exp(-16 * dt));
    this.groomEarPressRight += (targetEarPressR - this.groomEarPressRight) * (1 - Math.exp(-16 * dt));
    this.kneadAmount += (targetKnead - this.kneadAmount) * (1 - Math.exp(-9 * dt));

    // ── BrainFrame (P1/B4a): gates + vignette are the values the Avatar part of update() reads ──
    const frame = this.beginFrame(dt, now, {
      isCatMode,
      isTypingRecently,
      previewWanted,
      scruffWanted,
      peekWanted,
      dizzyActive,
      boopActive,
      chinActive,
      curiousNow,
      idleMs,
      sleepAfterMs,
      peekClamped,
      scruffClamped,
      curiousClamped,
    }, { act, actU, actEnv, groomHeadBob, groomHeadTilt, dozeTilt });
    return frame;
  }

  /** Gaze basis: window-local cursor direction, blended with the screen-centre basis on desktop (was update §3 prelude). */
  gazeBasis(): { gx: number; gy: number } {
    const eyeRefRelX = this.port.scene.catCenterX / this.port.scene.logicalW;
    const eyeRefRelY = (this.port.scene.catTopY + 0.24 * this.port.scene.catHeight) / this.port.scene.logicalH;
    const localDx = this.cursorRelX - eyeRefRelX;
    const localDy = this.cursorRelY - eyeRefRelY;
    const localGx = Math.tanh(localDx * 2.15);
    const localGy = Math.tanh(localDy * 2.05);
    let gx = localGx;
    let gy = localGy;
    if (this.eyeGazeMode === 'screen' && this.hasGlobalScreenCursor && !this.port.isEmbedded()) {
      const screenDx = Math.max(-1, Math.min(1, (this.lastMouseNX - 0.5) * 2));
      const screenDy = Math.max(-1, Math.min(1, (this.lastMouseNY - 0.5) * 2));
      const screenGx = Math.tanh(screenDx * 1.15);
      const screenGy = Math.tanh(screenDy * (screenDy < 0 ? 0.85 : 1.05));
      const localDist = Math.hypot(localDx, localDy);
      const localBlend = this.cursorOverCat ? 1 : 1 - smoothstep(0.38, 0.82, localDist);
      gx = screenGx * (1 - localBlend) + localGx * localBlend;
      gy = screenGy * (1 - localBlend) + localGy * localBlend;
    }
    this.frame!.params.gaze.x = gx;
    this.frame!.params.gaze.y = gy;
    return { gx, gy };
  }

  /** Pet-energy decay, squint, privacy cover envelope and purr intensity (was update §2 tail). */
  stepComfort(dt: number): void {
    const { scruffWanted, boopActive, dizzyActive } = this.frame!.gates;
    this.petEnergy = Math.max(0, this.petEnergy - dt * (this.cursorOverCat ? 0.22 : 1.15));
    const wantSquint =
      (this.petEnergy > 0.3 || this.chinAmount > 0.25 || this.kneadAmount > 0.3) &&
      !this.isCross &&
      !scruffWanted &&
      !boopActive &&
      !dizzyActive
        ? 1
        : 0;
    this.squintAmount += (wantSquint - this.squintAmount) * (1 - Math.exp(-12 * dt));
    const wantPrivacy = this.privacyMode ? 1 : 0;
    this.privacyClose += (wantPrivacy - this.privacyClose) * (1 - Math.exp(-14 * dt));
    if (!this.port.isSprite() && !this.privacyMode && !scruffWanted && !dizzyActive) {
      if (this.treatPhase === 'licking') {
        this.port.purr(0.76, 'normal');
      } else if (this.chinAmount > 0.25) {
        this.port.purr(this.chinAmount, 'chin');
      } else if (this.petEnergy > 0.3 && this.squintAmount > 0.25) {
        this.port.purr(this.squintAmount, 'normal');
      } else if (this.kneadAmount > 0.25) {
        this.port.purr(this.kneadAmount * 0.72, 'knead');
      } else {
        this.port.purr(0);
      }
    } else {
      this.port.purr(0);
    }
  }


  // ───────────── BrainFrame (P1/B4a) ─────────────

  /** Start this frame's BrainFrame from the gates / vignette step() just decided. Pure: reads only. */
  private beginFrame(
    dt: number,
    now: number,
    gates: BrainGates,
    vignette: VignetteFrame,
  ): BrainFrame {
    const frame: BrainFrame = {
      t: now,
      dt,
      state: 'idle',
      gates,
      vignette,
      params: this.readParams(0, 0),
      input: this.readInput(),
      intents: this.intentLog,
      limbs: {},
    };
    frame.state = this.behaviorState(now, gates);
    this.frame = frame;
    return frame;
  }

  /** End of the engine's update(): snapshot the continuous params / input / state. Pure: reads only. */
  // ───────────── P1/B4b: limb choices (pure functions in ./limbs2d.ts) ─────────────

  /** Latest held key booked for this paw side (was KuroCatEngine.latestHeldKeyFor). */
  latestHeldKeyFor(side: PawSide): HeldKeyEntry | null {
    return latestHeldKeyFor(this.heldKeys.values(), side);
  }

  /** May the gamepad put the tail on a control this frame? */
  gamepadTailGate(gamepadActive: boolean): boolean {
    return gamepadTailGate({
      gamepadActive,
      privacyMode: this.privacyMode,
      asleep: this.asleep,
      peekAmount: this.peekAmount,
    });
  }

  /** Gamepad third-hand tail allocation; updates gpTailWasActive / gpTailLastTargetKey. */
  assignGamepadTail(
    gated: boolean,
    limbsTail: boolean,
    tailKey: string,
  ): { claim: boolean; switched: boolean; release: boolean } {
    const r = assignGamepadTail(
      { gpTailWasActive: this.gpTailWasActive, gpTailLastTargetKey: this.gpTailLastTargetKey },
      gated,
      limbsTail,
      tailKey,
    );
    this.gpTailWasActive = r.gpTailWasActive;
    this.gpTailLastTargetKey = r.gpTailLastTargetKey;
    return { claim: r.claim, switched: r.switched, release: r.release };
  }

  /**
   * Per-frame paw modes (the mode-choosing half of the old updatePaw) for both paws, from the Brain
   * state and the paws as the previous step left them; also fills `frame.limbs`. Called by the
   * engine right before it runs the paw IK, at the spot the old updatePaw calls were.
   */
  stepLimbs(
    now: number,
    dt: number,
    left: PawSnapshot,
    right: PawSnapshot,
    scene: {
      isSprite: boolean;
      gamepadActive: boolean;
      padHolding: boolean;
      tabletActive: boolean;
      tailActive: boolean;
      tailPressed: boolean;
      tailKeyId: string | undefined;
    },
  ): { left: PawDecision; right: PawDecision } {
    const base = {
      now,
      dt,
      isSprite: scene.isSprite,
      privacyClose: this.privacyClose,
      privacyMode: this.privacyMode,
      peekAmount: this.peekAmount,
      scruffAmount: this.scruffAmount,
      treatActive: this.treatActive,
      treatPhase: this.treatPhase,
      idleAct: this.idleAct,
      groomAmount: this.groomAmount,
      gamepadActive: scene.gamepadActive,
      asleep: this.asleep,
      stretchAmount: this.stretchAmount,
      kneadAmount: this.kneadAmount,
      mouseLeftDown: this.mouseLeftDown,
      mouseRightDown: this.mouseRightDown,
      mouseMiddleDown: this.mouseMiddleDown,
      padHolding: scene.padHolding,
      lastMouseMoveAt: this.lastMouseMoveAt,
      lastAnyKeyAt: this.lastAnyKeyAt,
      heldKeyCount: this.heldKeys.size,
    };
    const l = selectPawMode({ ...base, heldKey: this.latestHeldKeyFor('left') }, left);
    const r = selectPawMode({ ...base, heldKey: this.latestHeldKeyFor('right') }, right);
    const frame = this.frame;
    if (frame) {
      const prev = this.prevLimbs;
      const ctx = {
        tabletActive: scene.tabletActive,
        isSprite: scene.isSprite,
        treatSwatSide: this.treatSwatSide,
        treatPhase: this.treatPhase,
      };
      const paw = (d: PawDecision, prevCmd: typeof prev.leftHand) =>
        limbCommand(limbModeForPaw(d, ctx), prevCmd, now, {
          keyId: d.mode === 'poke' && d.heldKey ? d.heldKey.specId : undefined,
          pressed: d.mode === 'poke' ? d.heldKey != null : undefined,
        });
      frame.limbs = {
        leftHand: paw(l, prev.leftHand),
        rightHand: paw(r, prev.rightHand),
        tail: limbCommand(scene.tailActive ? 'strike' : 'tailSway', prev.tail, now, {
          keyId: scene.tailActive ? scene.tailKeyId : undefined,
          pressed: scene.tailActive ? scene.tailPressed : undefined,
        }),
      };
      this.prevLimbs = frame.limbs;
    }
    return { left: l, right: r };
  }

  /** Last frame's limb commands (only to carry `since`; not part of the behaviour state). */
  prevLimbs: BrainFrame['limbs'] = {};

  publish(now: number): void {
    const frame = this.frame;
    if (!frame) return;
    frame.params = this.readParams(frame.params.gaze.x, frame.params.gaze.y);
    frame.input = this.readInput();
    frame.state = this.behaviorState(now, frame.gates);
    // Intents emitted from here on (input handlers before the next step()) go to the next frame.
    this.intentLog = [];
  }

  private readInput(): BrainFrame['input'] {
    return {
      mouse: {
        left: this.mouseLeftDown,
        right: this.mouseRightDown,
        middle: this.mouseMiddleDown,
        lastMoveAt: this.lastMouseMoveAt,
        lastClickAt: this.lastMouseClickAt,
      },
      cursor: { relX: this.cursorRelX, relY: this.cursorRelY, overPet: this.cursorOverCat, hasPointer: this.hasPointerPosition },
      screenCursor: { nx: this.lastMouseNX, ny: this.lastMouseNY, known: this.hasGlobalScreenCursor },
      lastAnyKeyAt: this.lastAnyKeyAt,
      lastInputAt: this.lastInputAt,
      heldKeyCount: this.heldKeys.size,
    };
  }

  private readParams(gx: number, gy: number): ContinuousParams {
    return {
      gaze: { x: gx, y: gy, mode: this.eyeGazeMode },
      sleepAmount: this.sleepAmount,
      asleep: this.asleep,
      typingEnergy: this.typingEnergy,
      curious: this.curiousAmount,
      cross: this.crossAmount,
      isCross: this.isCross,
      crossHuffDir: this.crossHuffDir,
      annoy: this.annoy,
      petBliss: this.squintAmount,
      petEnergy: this.petEnergy,
      chin: this.chinAmount,
      boop: this.boopAmount,
      boopCrossEye: this.boopCrossEye,
      dizzy: this.dizzyAmount,
      scruff: { amount: this.scruffAmount, swing: this.scruffSwing, dragVelX: this.scruffDragVelX, dragging: this.isDragging },
      peek: {
        edge: this.peekEdge,
        previewEdge: this.peekPreviewEdge,
        visualEdge: this.peekVisualEdge,
        // 拍板 14/16: published amount capped at 1.0; this.peekAmount (internal spring value, ≤1.06) unchanged.
        amount: peekParamAmount(this.peekAmount),
        hover: this.peekHover,
      },
      privacy: { active: this.privacyMode, close: this.privacyClose, typingAt: this.privacyTypingAt },
      tailGlance: this.tailGlanceAmount,
      wag: this.wag.amount,
      tailYowl: { open: this.tailYowlAmount, width: this.tailYowlWidth },
      vignette: {
        dozeLid: this.dozeLidClose,
        dozeNod: this.dozeNod,
        yawn: this.yawnAmount,
        stretch: this.stretchAmount,
        groom: this.groomAmount,
        groomLick: this.groomLickAmount,
        groomEarPress: [this.groomEarPressLeft, this.groomEarPressRight],
        knead: this.kneadAmount,
        kneadPhase: this.kneadPhase,
      },
      treat: {
        active: this.treatActive,
        phase: this.treatPhase,
        amount: this.treatAmount,
        fedCount: this.treatFedCount,
        flavor: this.treatFlavor,
        autoDemo: this.treatAutoDemo,
        swatSide: this.treatSwatSide,
        swatUntil: this.treatSwatUntil,
      },
    };
  }

  /** Main behaviour state; priority mirrors getStateSummary(), then treat / typing / mousing / idle. Pure. */
  private behaviorState(now: number, gates: BrainGates): BehaviorState {
    const previewActive = this.peekPreviewEdge !== 'none';
    const scruffActive = !previewActive && (this.isDragging || now < this.scruffDemoUntil || this.scruffAmount > 0.35);
    if (this.privacyMode) return 'privacy';
    if (previewActive) return 'peekPreview';
    if (this.dizzyAmount > 0.15) return 'dizzy';
    if (scruffActive) return 'scruffed';
    if (this.peekAmount > 0.45) return 'peeking';
    if (this.boopAmount > 0.15) return 'boop';
    if (this.isCross) return 'cross';
    if (this.tailGlanceAmount > 0.25) return 'tailAlert';
    if (this.chinAmount > 0.25) return 'chinScratch';
    if (this.sleepAmount > 0.5) return 'asleep';
    const k = this.idleAct?.kind;
    if (k === 'doze' || k === 'yawn' || k === 'stretch' || k === 'groom' || k === 'knead') return 'idleVignette';
    if (now < this.curiousUntil) return 'curious';
    if (this.squintAmount > 0.35) return 'petted';
    if (this.treatActive) return 'treat';
    if (gates.isTypingRecently) return 'typing';
    if (this.mouseLeftDown || this.mouseRightDown || now - this.lastMouseMoveAt < MOUSE_BUSY_MS.cat) return 'mousing';
    return 'idle';
  }
}
