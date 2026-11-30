/**
 * BrainPort2D — the one narrow interface the 2D Brain talks to the rest of the pet through (P1/B4c).
 *
 * Before B4c the Brain read and wrote 51 members of KuroCatEngine directly (`this.host.*`, see
 * notes/p1-b4a-report.md §问题 1). Now it only sees this port; the engine side implements it
 * (`Engine2DBrainPort` in src/catEngine.ts).
 *
 * Rule: **immediate intents（意图当场执行）** — see notes/p1-intent-protocol.md §8.
 *  1. Every side effect the Brain has on the Avatar / Scene / Host (spring impulse, FX particle,
 *     render-pacing wake, sprite-avatar cue, sound cue, callback) is an `ImmediateIntent`.
 *  2. The Brain emits it at exactly the spot where the old direct call was. `Brain2D.fx()` first appends
 *     it to the current intent log (→ `BrainFrame.intents`), then calls `port.apply(intent)`
 *     synchronously, which performs the very same call the Brain used to make. So call time and order —
 *     and therefore the seeded RNG draw order and the audio call order — are unchanged.
 *  3. `apply()` never calls back into the Brain except where the old code did (sound callback
 *     `onYowlStart`, the host's onTreatUpdate / onInteractionSync listeners).
 *  4. Continuous per-frame drives are not intents (they would flood the log): `purr()` and the frame
 *     sync point `syncPeekPose()`. Queries are pure reads.
 *  5. `BrainFrame.intents` of frame N = every intent emitted after frame N-1's `publish()` (input
 *     handlers between frames) up to frame N's `publish()`. Nobody consumes it yet; a consumer must
 *     NOT re-apply them (they already happened) — it is a record for later batches (B5 3D, B7 Avatar).
 */
import type { CatFxParticle, CatHitZone, Vec2 } from '../catEngine';
import type { PetInteractionEvent } from '../petInteraction';
import type { TreatStatusSnapshot } from '../treatTypes';
import type { Ms } from '../pet/runtime';

/** Avatar springs the Brain kicks on state edges (2D cat rig). */
export type AvatarSpring2D = 'squash' | 'earPerk' | 'headTilt' | 'deskHop';

/** One-shot sound cues (catAudio.play*). */
export type SfxCue =
  | { cue: 'treatLick' }
  | { cue: 'treatFinish' }
  | { cue: 'treatSwat' }
  | { cue: 'softLand' }
  | { cue: 'dizzy' }
  | { cue: 'boopSneeze' }
  | { cue: 'tailFlick'; escalated: boolean; onYowlStart?: () => void };

/** Side effects the Brain performs right away (applied synchronously, also logged in BrainFrame.intents). */
export type ImmediateIntent =
  /** Avatar spring impulse (was host.<spring>Spring.kick(impulse)). */
  | { type: 'springKick'; spring: AvatarSpring2D; impulse: number }
  /** Ear twitch envelope set to `amount` (was host.earTwitchLeft/Right = amount). */
  | { type: 'earTwitch'; side: 'left' | 'right'; amount: number }
  /** FX particle (hearts, stars, dust, sneeze, sparkle …) (was host.fxParticles.push). */
  | { type: 'fxSpawn'; particle: CatFxParticle }
  /** Render pacing wake (was host.wakeAction(at) / host.wakeAmbient(at)); `at` undefined = clock now. */
  | { type: 'pace'; level: 'action' | 'ambient'; at?: Ms }
  /** Sound cue (was catAudio.play*). */
  | ({ type: 'sfx' } & SfxCue)
  /** Sprite avatar (大肥鱼) cue (was host.dafeiyu.onPrivacyModeChanged / onPrivacyTyping). */
  | { type: 'spriteCue'; cue: 'privacyModeChanged'; active: boolean }
  | { type: 'spriteCue'; cue: 'privacyTyping' }
  /** Name tag glint + swing (was host.nameTag2d.triggerGlint(); kick(kick)). */
  | { type: 'nameTagGlint'; kick: number }
  /** Grumpy desk-thump animation restarts (was host.thumpPhase = 0). */
  | { type: 'tailThumpStart' }
  /** Next Zzz particle time (was host.nextZAt = at). */
  | { type: 'zzzAt'; at: Ms }
  /** Scene: clear key bubbles + all key-cap press animations (privacy on). */
  | { type: 'keyVisualsReset' }
  /** Scene: un-press one key cap (lost KeyUp fallback). */
  | { type: 'keyVisualRelease'; specId: string }
  /** Host callback onTreatUpdate(status). */
  | { type: 'treatStatus'; status: TreatStatusSnapshot }
  /** Host callback onInteractionSync(event). */
  | { type: 'interactionSync'; event: PetInteractionEvent };

/** Scene geometry the Brain reads (live view of Scene2D; read-only). */
export interface SceneGeometry2D {
  readonly logicalW: number;
  readonly logicalH: number;
  readonly catCenterX: number;
  readonly catTopY: number;
  readonly catBaseY: number;
  readonly catHeight: number;
}

export interface BrainPort2D {
  // —— immediate intents ——
  /** Perform one side effect now (see the rule above). */
  apply(intent: ImmediateIntent): void;

  // —— continuous drives / frame sync points (not logged) ——
  /** Purr loudness this frame (catAudio.setPurrIntensity). */
  purr(...args: [intensity: number, tone?: 'normal' | 'chin' | 'knead']): void;
  /** Recompute the Avatar's edge-peek transform from the Brain's peek state, at this point of step(). */
  syncPeekPose(): void;

  // —— queries (pure reads) ——
  /** Scene2D layout (live). */
  readonly scene: SceneGeometry2D;
  /** Sprite avatar (大肥鱼) instead of the cat rig (B6 → capabilities). */
  isSprite(): boolean;
  /** Embedded (托管) mode. */
  isEmbedded(): boolean;
  /** Engine elapsed time, seconds. */
  elapsed(): number;
  /** Avatar 2.5D face turn (for FX placement). */
  faceTurnX(): number;
  /** Point along the Avatar's spine (FX / tail anchors). */
  spinePoint(t: number, breath: number): Vec2;
  /** Avatar mouth anchor for the treat prop. */
  treatMouth(): Vec2;
  /** Avatar hit zone under a logical point. */
  hitTestZone(lx: number, ly: number): CatHitZone;
  /** Sprite avatar: is the cursor near its edge-peek head? */
  nearSpritePeekHead(relX: number, relY: number): boolean;
  /** Client (CSS px) → logical point, unclamped; null when the canvas / viewport is degenerate. */
  clientToLogical(clientX: number, clientY: number): Vec2 | null;
  /** Avatar's live tail curve (last point = tip). */
  tailCurve(): readonly Vec2[];
  /** Trackpad scene has a finger down. */
  trackpadTouching(): boolean;
  /** Is anybody listening to treat status (onTreatUpdate set)? */
  wantsTreatStatus(): boolean;
}

/** Cap on intents kept while no frame publishes (engine stopped, inputs still arriving). */
export const MAX_PENDING_INTENTS = 512;
