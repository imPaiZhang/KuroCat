/**
 * Brain → Avatar / Scene / Host immediate intents — protocol v3 (P1/B5b).
 *
 * v2 (B4c) carried 2D pixel particles (`fxSpawn{particle}`) and was therefore tied to the 2D rig.
 * v3 makes the FX intents **semantic**: the Brain says *what* happens *where on the body*
 * ("头部打喷嚏" = `sneeze`, "下巴冒爱心" = `chinHeart`), and each port (2D: Engine2DBrainPort in
 * catEngine.ts; 3D: src/brain/port3d.ts) turns it into its own particles in its own coordinates.
 *
 * Determinism rule (same as v2 §8): the port applies an intent synchronously at the spot where the Brain
 * emits it, so any per-particle jitter randoms the port draws are drawn at the same moment and in the same
 * order as before. Randoms that decide Brain state or timing (when the next heart comes, which side) stay
 * in the Brain and travel in the intent (`side`).
 *
 * Nothing here imports a renderer.
 */
import type { PetInteractionEvent } from '../petInteraction';
import type { TreatStatusSnapshot } from '../treatTypes';
import type { Ms } from '../pet/runtime';

/**
 * Avatar spring channels the Brain kicks on state edges. Names are the 2D rig's; each port maps them
 * (3D: squash → sSquash, earPerk → sEars, headTilt → sTilt, deskHop → body hop).
 */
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

export type FxSide = -1 | 1;

/**
 * Semantic FX (v3). Anchor = the body part / prop the port resolves; the comment gives the 2D v2 particles
 * it replaces (2D port reproduces them bit for bit).
 */
export type FxCue =
  /** 猫条：嘴边冒一颗爱心（side 侧）。2D：1 heart，4 个抖动随机数。 */
  | { fx: 'treatHeart'; side: FxSide }
  /** 猫条吃完：嘴边两心一星。 */
  | { fx: 'treatFinish' }
  /** 不耐烦拍猫条：猫条尖端一颗星（side = 拍的方向）。 */
  | { fx: 'treatSwatSparkle'; side: FxSide }
  /** 叫名字：头两侧各一心一星。 */
  | { fx: 'nameCalled' }
  /** 拎起后落地：脚下两团灰尘。2D：每团 1 个随机数。 */
  | { fx: 'landDust' }
  /** 戳尾巴：尾尖一颗星。 */
  | { fx: 'tailPokeSparkle' }
  /** 点鼻子后头部打喷嚏：鼻前三颗喷嚏点。2D：每颗 2 个随机数。 */
  | { fx: 'sneeze' }
  /** 挠下巴：下巴（头侧）冒一颗爱心（side 侧）。2D：4 个抖动随机数。 */
  | { fx: 'chinHeart'; side: FxSide }
  /** 理毛结束：头侧两颗星（side = 理毛那侧）。 */
  | { fx: 'groomSparkle'; side: FxSide };

/**
 * Jitter randoms a port draws for each FX cue (B5b-3). The port shares the Brain's seeded RNG, so every
 * port must draw exactly this many — otherwise the Brain's later decisions (next idle fidget, heart timing …)
 * see a different random sequence on each renderer. Values = the 2D port (reference, 拍板 18).
 */
export const FX_JITTER_DRAWS: Readonly<Record<FxCue['fx'], number>> = {
  treatHeart: 4,
  treatFinish: 0,
  treatSwatSparkle: 0,
  nameCalled: 0,
  landDust: 2,
  tailPokeSparkle: 0,
  sneeze: 6,
  chinHeart: 4,
  groomSparkle: 0,
};

/** Side effects the Brain performs right away (applied synchronously, also logged in BrainFrame.intents). */
export type ImmediateIntent =
  /** Avatar spring impulse. */
  | { type: 'springKick'; spring: AvatarSpring2D; impulse: number }
  /** Ear twitch envelope set to `amount` (Avatar decays it). */
  | { type: 'earTwitch'; side: 'left' | 'right'; amount: number }
  /** Semantic FX (v3) at time `at`. Replaces v2 `fxSpawn{particle}`. */
  | { type: 'fx'; cue: FxCue; at: Ms }
  /** Render pacing wake; `at` undefined = clock now. */
  | { type: 'pace'; level: 'action' | 'ambient'; at?: Ms }
  /** Sound cue. */
  | ({ type: 'sfx' } & SfxCue)
  /** Sprite avatar (大肥鱼) cue. */
  | { type: 'spriteCue'; cue: 'privacyModeChanged'; active: boolean }
  | { type: 'spriteCue'; cue: 'privacyTyping' }
  /** Name tag glint + swing. */
  | { type: 'nameTagGlint'; kick: number }
  /** Grumpy desk-thump animation restarts. */
  | { type: 'tailThumpStart' }
  /** Next Zzz particle time. */
  | { type: 'zzzAt'; at: Ms }
  /** Scene: clear key bubbles + all key-cap press animations (privacy on). */
  | { type: 'keyVisualsReset' }
  /** Scene: un-press one key cap (lost KeyUp fallback). */
  | { type: 'keyVisualRelease'; specId: string }
  /** Host callback onTreatUpdate(status). */
  | { type: 'treatStatus'; status: TreatStatusSnapshot }
  /** Host callback onInteractionSync(event). */
  | { type: 'interactionSync'; event: PetInteractionEvent };
