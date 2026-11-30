/**
 * port3d — the 3D side of the Brain → Avatar intent protocol (P1/B5b, protocol v3).
 *
 * Status (end of B5b):
 *  - FX: KuroCatEngine3D emits its semantic FX through `applyIntent3D` (same cues as Brain2D: 头部打喷嚏
 *    `sneeze`, 下巴冒爱心 `chinHeart`, 猫条爱心 `treatHeart` …); the 3D target turns them into its own sprites at
 *    its own anchors and draws the same number of jitter randoms as 2D (FX_JITTER_DRAWS, B5b-3).
 *  - Mood core: the shared src/brain/mood.ts (sleep / curious / cross / idle scheduler) runs on the 3D engine
 *    and its intents (zzzAt, tailThumpStart, pace) come through here.
 *  - Not yet (B5c): scruff / dizzy / boop / chin / tail-poke / treat / peek / privacy and the input handlers
 *    are still the 3D engine's own copy; Brain2D as a whole does not drive the 3D engine yet.
 *
 * Mapping (v3 intent → 3D):
 *  | intent                | 3D                                                     | note |
 *  |-----------------------|--------------------------------------------------------|------|
 *  | springKick squash     | sSquash.kick                                           | impulse scale differs (2D 2.6 vs 3D 0.85 for sneeze) → B5b-7 |
 *  | springKick earPerk    | sEars.kick                                             | |
 *  | springKick headTilt   | sRoll.kick                                             | 3D also kicks sPitch on boop (no 2D counterpart) → B5b-7 |
 *  | springKick deskHop    | sDeskHop.kick                                          | |
 *  | earTwitch             | sEars.kick(amount)                                     | 3D has no separate twitch envelopes → B5b-8 |
 *  | fx                    | spawnFx3D(cue)                                         | own anchors, own jitter randoms (count differs from 2D) → B5b-3/4 |
 *  | pace                  | wakeRendering()                                        | 3D has one render-wake level |
 *  | sfx                   | catAudio.play*                                         | same cues |
 *  | spriteCue             | (none: no sprite avatar in 3D)                         | |
 *  | nameTagGlint          | nameTag3d.triggerGlint(); kickTag(k)                   | |
 *  | tailThumpStart        | thumpPhase = 0                                         | |
 *  | zzzAt                 | nextZ = at (3D brain clock = elapsed seconds)          | time base → B5b-6 |
 *  | keyVisualsReset       | desk.releaseAllKeys()                                  | |
 *  | keyVisualRelease      | desk.releaseAllKeys() (3D has no per-key release yet)  | |
 *  | treatStatus           | onTreatUpdate(status)                                  | |
 *  | interactionSync       | onInteractionSync(event)                               | |
 */
import type { AvatarSpring2D, FxCue, ImmediateIntent, SfxCue } from './intents';
import type { TreatStatusSnapshot } from '../treatTypes';
import type { PetInteractionEvent } from '../petInteraction';

/** 3D spring channels a Brain spring name maps to. */
export type Spring3D = 'sSquash' | 'sEars' | 'sRoll' | 'sDeskHop';

export const SPRING_2D_TO_3D: Readonly<Record<AvatarSpring2D, Spring3D>> = {
  squash: 'sSquash',
  earPerk: 'sEars',
  headTilt: 'sRoll',
  deskHop: 'sDeskHop',
};

/** What the 3D engine exposes to the port (implemented by KuroCatEngine3D.intentTarget3D()). */
export interface Port3DTarget {
  kickSpring(spring: Spring3D, impulse: number): void;
  spawnFx(cue: FxCue): void;
  wakeRendering(): void;
  playSfx(cue: SfxCue): void;
  nameTagGlint(kick: number): void;
  restartThump(): void;
  /** Next Zzz time on the 3D brain clock (elapsed seconds until B5b-6 moves 3D to the ms clock). */
  setNextZzzAt(atMs: number): void;
  releaseAllKeyVisuals(): void;
  treatStatus(status: TreatStatusSnapshot): void;
  interactionSync(event: PetInteractionEvent): void;
}

/** Apply one v3 immediate intent to the 3D Avatar / Scene / Host, synchronously. */
export function applyIntent3D(t: Port3DTarget, intent: ImmediateIntent): void {
  switch (intent.type) {
    case 'springKick':
      t.kickSpring(SPRING_2D_TO_3D[intent.spring], intent.impulse);
      return;
    case 'earTwitch':
      t.kickSpring('sEars', intent.amount);
      return;
    case 'fx':
      t.spawnFx(intent.cue);
      return;
    case 'pace':
      t.wakeRendering();
      return;
    case 'sfx': {
      const { type: _type, ...cue } = intent;
      t.playSfx(cue as SfxCue);
      return;
    }
    case 'spriteCue':
      return;
    case 'nameTagGlint':
      t.nameTagGlint(intent.kick);
      return;
    case 'tailThumpStart':
      t.restartThump();
      return;
    case 'zzzAt':
      t.setNextZzzAt(intent.at);
      return;
    case 'keyVisualsReset':
    case 'keyVisualRelease':
      t.releaseAllKeyVisuals();
      return;
    case 'treatStatus':
      t.treatStatus(intent.status);
      return;
    case 'interactionSync':
      t.interactionSync(intent.event);
      return;
  }
}
