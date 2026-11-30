/**
 * limbs2d — the Brain side of the 2D paw / tail logic (P1 / B4b, "搬家").
 *
 * Every function here is pure: it reads the Brain state and a snapshot of the paws as they were
 * left by the previous frame (or by an earlier input event this frame) and returns a decision.
 * Nothing here draws a random number, calls audio, touches a spring or writes engine state; the
 * engine (Avatar side) applies the decision and keeps doing the IK, follow rates, curl/idle blending,
 * smears and drawing exactly where they were.
 *
 * The bodies are the original branches of KuroCatEngine (src/catEngine.ts) moved verbatim:
 *  - shouldUseTailForKey          ← KuroCatEngine.shouldUseTailForKey
 *  - keySplitCol / assignKeyLimb  ← the hand choice in onKeyDown (splitCol, space alternation)
 *  - strikeCommand                ← chosen.mode = 'poke' / other → 'curled' in onKeyDown
 *  - pointerClaim / pointerRelease← leftPaw.mode = 'mouse' in onGlobalMouseMove / onMouseDown /
 *                                   onMouseWheel / onTrackpad, and the release in setMouseVisible(false)
 *  - gamepadTailGate / assignGamepadTail ← the gamepad "third hand" tail allocation in update()
 *  - latestHeldKeyFor             ← KuroCatEngine.latestHeldKeyFor
 *  - selectPawMode                ← the mode-choosing half of updatePaw
 * Names of the moved identifiers are unchanged.
 */
import type { TailKeyMode } from '../tailKeyTypes';
import type { TreatPhase } from '../treatTypes';
import {
  PAW_TO_LIMB_MODE,
  type LimbCommand,
  type LimbMode,
  type Ms,
  type PawMode,
} from '../pet/types';

export type PawSide = 'left' | 'right';

/** One held key as the Brain books it (same shape as Brain2D.heldKeys values). */
export interface HeldKeyEntry {
  side: PawSide;
  specId: string;
  x: number;
  y: number;
  at: number;
}

/** What the Brain may read of a paw: the Avatar-owned state as of the previous step. */
export interface PawSnapshot {
  readonly side: PawSide;
  readonly mode: PawMode;
  readonly pokeTime: number;
  readonly lastActiveAt: number;
}

/** Keys the 'edge' tail mode never takes (WASD cluster + space). Was a module const in catEngine.ts. */
export const EDGE_PROTECTED_WASD_IDS: ReadonlySet<string> = new Set([
  'q', 'w', 'e', 'a', 's', 'd', 'z', 'x', 'c', 'space',
]);

// ───────────────────────────── key → limb ─────────────────────────────

export interface HandBusy {
  leftHeld: number;
  rightHeld: number;
  rightBusy: boolean;
}

/** Hand occupancy for the procedural cat: counts the Brain's held keys + the right paw's recent strike. */
export function catHandBusy(
  heldKeys: Iterable<HeldKeyEntry>,
  rightPaw: PawSnapshot,
  now: number,
): HandBusy {
  let leftHeld = 0;
  let rightHeld = 0;
  for (const h of heldKeys) {
    if (h.side === 'left') leftHeld += 1;
    else rightHeld += 1;
  }
  const rightBusy = rightHeld > 0 || (rightPaw.mode === 'poke' && now - rightPaw.lastActiveAt < 135);
  return { leftHeld, rightHeld, rightBusy };
}

export interface TailForKeyInput {
  tailKeyMode: TailKeyMode;
  /** 拍板 13 (P1/B5): a grumpy pet never uses its tail on a key, in every mode (2D and 3D). */
  isCross: boolean;
  tailKeyIdSet: ReadonlySet<string>;
  specId: string;
  /** Scene x of the key centre (rawKeyPt.x). */
  keyX: number;
  /** Scene2D.edgeTailThresholdX() — read only in 'edge' mode. */
  edgeThresholdX: () => number;
  /**
   * Optional scene-provided right-edge test for 'edge' mode (3D: KeyboardAndMouse3D.isRightEdgeTailKey).
   * When given it replaces `keyX >= edgeThresholdX()`; the WASD protection still applies. (P1/B5)
   */
  isEdgeKey?: (specId: string) => boolean;
  activelyMousing: boolean;
  /** Hand occupancy — read only in 'smart' mode (cat: catHandBusy; sprite avatar: its own hand state). */
  busy: () => HandBusy;
  typingEnergy: number;
  prevAnyKeyAt: number;
  recentKeyCount: number;
  now: number;
}

/** Tail as the "third hand" (tail-key modes off / custom / edge / smart). */
export function shouldUseTailForKey(i: TailForKeyInput): boolean {
  if (i.tailKeyMode === 'off') return false;
  if (i.isCross) return false;
  if (i.tailKeyMode === 'custom') {
    return i.tailKeyIdSet.has(i.specId);
  }
  if (i.tailKeyMode === 'edge') {
    if (EDGE_PROTECTED_WASD_IDS.has(i.specId)) return false;
    if (i.isEdgeKey) return i.isEdgeKey(i.specId);
    const edgeThresholdX = i.edgeThresholdX();
    return i.keyX >= edgeThresholdX;
  }

  // 'smart' (第三只手 · 智能忙碌时出尾):
  // 1) Both hands occupied -> tail leaps in as a real third hand for any extra key!
  const { leftHeld, rightHeld, rightBusy } = i.busy();
  const thirdHandBusy =
    (i.activelyMousing && rightBusy) ||
    (leftHeld > 0 && rightHeld > 0) ||
    leftHeld + rightHeld >= 2;
  if (thirdHandBusy) return true;

  // 2) Satisfying punctuation flourish: tail slaps Enter / Numpad Enter right after typing a burst!
  if (
    (i.specId === 'enter' || i.specId === 'np_ent') &&
    (i.typingEnergy > 0.24 || (i.now - i.prevAnyKeyAt < 450 && i.recentKeyCount >= 2))
  ) {
    return true;
  }
  return false;
}

/** Column (in key units, screen order) where the left paw hands over to the right paw. */
export function keySplitCol(layout: string, isCatFacing: boolean): number {
  return layout === '108'
    ? isCatFacing
      ? 12.2
      : 8.4
    : layout === '98'
      ? isCatFacing
        ? 10.6
        : 8.0
      : 7.5;
}

export interface KeyLimbInput {
  isSpace: boolean;
  activelyMousing: boolean;
  /** Key centre column in screen order (mirrored when the keyboard faces the cat). */
  screenKeyCol: number;
  splitCol: number;
  lastSpacePaw: PawSide;
}

/**
 * Space-bar alternation memory for engines that keep it outside Brain2D (3D, P1/B5 拍板 8).
 * Same initial value as Brain2D.lastSpacePaw. A class instance, so the 3D baseline hash does not
 * see it as a new engine field (its effect on paw choice is visible).
 */
export class SpacePawAlternation {
  lastSpacePaw: PawSide = 'left';
}

/** Which paw strikes a (non-tail) key. Space alternates paws unless the left paw is on the mouse. */
export function assignKeyLimb(i: KeyLimbInput): { side: PawSide; lastSpacePaw: PawSide } {
  if (i.isSpace) {
    if (i.activelyMousing) {
      return { side: 'right', lastSpacePaw: i.lastSpacePaw };
    }
    const next: PawSide = i.lastSpacePaw === 'left' ? 'right' : 'left';
    return { side: next, lastSpacePaw: next };
  }
  if (i.activelyMousing) return { side: 'right', lastSpacePaw: i.lastSpacePaw };
  if (i.screenKeyCol < i.splitCol) return { side: 'left', lastSpacePaw: i.lastSpacePaw };
  return { side: 'right', lastSpacePaw: i.lastSpacePaw };
}

/**
 * Mode changes caused by a key strike: the chosen paw goes to 'poke'; the other paw tucks to
 * 'curled' if it was resting and the left paw is not on the mouse. `fromRest` tells the Avatar to
 * start the arm from the live curled-paw position (it was hidden); `fromPoke` lets it leave a smear.
 */
export function strikeCommand(
  chosen: PawSnapshot,
  other: PawSnapshot,
  activelyMousing: boolean,
): { mode: PawMode; fromPoke: boolean; fromRest: boolean; otherMode: PawMode | null } {
  return {
    mode: 'poke',
    fromPoke: chosen.mode === 'poke',
    fromRest: chosen.mode === 'curled' || chosen.mode === 'idle',
    otherMode: other.mode === 'idle' && !activelyMousing ? 'curled' : null,
  };
}

/** Pointer devices (mouse move / click / wheel, trackpad contact) always claim the left paw. */
export function pointerClaim(): { side: PawSide; mode: PawMode } {
  return { side: 'left', mode: 'mouse' };
}

/** Hiding the desk mouse frees the left paw if it was on it; null = leave it as is. */
export function pointerRelease(left: PawSnapshot): PawMode | null {
  return left.mode === 'mouse' ? 'idle' : null;
}

// ───────────────────────────── gamepad third hand ─────────────────────────────

/** Whether the gamepad may route a control onto the tail this frame (cat avatar only). */
export function gamepadTailGate(i: {
  gamepadActive: boolean;
  privacyMode: boolean;
  asleep: boolean;
  peekAmount: number;
}): boolean {
  return i.gamepadActive && !i.privacyMode && !i.asleep && i.peekAmount < 0.22;
}

export interface GamepadTailState {
  gpTailWasActive: boolean;
  gpTailLastTargetKey: string;
}

/**
 * Gamepad tail allocation. `limbsTail` = the Scene's gamepad limb solve had a third control for the
 * tail (only meaningful when `gated`). Returns the next state plus what the Avatar must do:
 * `claim` (tail on that control; `switched` = new control → windup tap), `release` (control let go
 * → release the tail unless keys still hold it).
 */
export function assignGamepadTail(
  prev: GamepadTailState,
  gated: boolean,
  limbsTail: boolean,
  tailKey: string,
): GamepadTailState & { claim: boolean; switched: boolean; release: boolean } {
  if (gated) {
    if (limbsTail) {
      const switched = !prev.gpTailWasActive || tailKey !== prev.gpTailLastTargetKey;
      return { gpTailWasActive: true, gpTailLastTargetKey: tailKey, claim: true, switched, release: false };
    }
    if (prev.gpTailWasActive) {
      return { gpTailWasActive: false, gpTailLastTargetKey: '', claim: false, switched: false, release: true };
    }
    return { ...prev, claim: false, switched: false, release: false };
  }
  if (prev.gpTailWasActive) {
    return { gpTailWasActive: false, gpTailLastTargetKey: '', claim: false, switched: false, release: false };
  }
  return { ...prev, claim: false, switched: false, release: false };
}

// ───────────────────────────── per-frame paw mode ─────────────────────────────

export function latestHeldKeyFor(
  heldKeys: Iterable<HeldKeyEntry>,
  side: PawSide,
): HeldKeyEntry | null {
  let best: HeldKeyEntry | null = null;
  for (const entry of heldKeys) {
    if (entry.side === side && (!best || entry.at >= best.at)) {
      best = entry;
    }
  }
  return best;
}

/** Brain state + scene flags the paw-mode choice reads (all values as of this point in update()). */
export interface PawSelectInput {
  now: number;
  dt: number;
  /** Sprite avatar (大肥鱼): no privacy cover / treat / gamepad poses. B6 → capabilities. */
  isSprite: boolean;
  privacyClose: number;
  privacyMode: boolean;
  peekAmount: number;
  scruffAmount: number;
  treatActive: boolean;
  treatPhase: TreatPhase;
  idleAct: { kind: string; side: -1 | 1 } | null;
  groomAmount: number;
  gamepadActive: boolean;
  asleep: boolean;
  stretchAmount: number;
  kneadAmount: number;
  mouseLeftDown: boolean;
  mouseRightDown: boolean;
  mouseMiddleDown: boolean;
  /** Trackpad enabled and at least one contact down. */
  padHolding: boolean;
  lastMouseMoveAt: number;
  lastAnyKeyAt: number;
  heldKeyCount: number;
  heldKey: HeldKeyEntry | null;
}

/**
 * Which target the Avatar computes this frame. Mostly equal to the mode, except:
 *  - 'mouse' keeps the mouse/stylus/pad target even when the hold just ran out (mode → poke/idle);
 *  - 'held' = pressed onto the latest held key (mode 'poke');
 *  - 'keep' = no new target (a poke still settling, or the poke → mouse hand-back).
 */
export type PawPose =
  | 'privacy' | 'scruff' | 'treat' | 'peek' | 'groom' | 'gamepad' | 'stretch' | 'knead'
  | 'mouse' | 'held' | 'curled' | 'idle' | 'keep';

export interface PawDecision {
  side: PawSide;
  mode: PawMode;
  pose: PawPose;
  /** Next pokeTime (Avatar writes it back). */
  pokeTime: number;
  /** Paw counts as active this frame (Avatar sets lastActiveAt = now). */
  touched: boolean;
  heldKey: HeldKeyEntry | null;
}

const SPECIAL_MODES: ReadonlySet<PawMode> = new Set<PawMode>([
  'privacy', 'scruff', 'peek', 'groom', 'gamepad', 'stretch', 'knead', 'treat',
]);

/**
 * The mode-choosing half of updatePaw, verbatim. Priority:
 * privacy > scruff > treat > peek > groom > gamepad > stretch > knead > mouse / poke / curled / idle.
 */
export function selectPawMode(i: PawSelectInput, paw: PawSnapshot): PawDecision {
  const heldKey = i.heldKey;
  const now = i.now;
  const act = i.idleAct;
  let mode: PawMode = paw.mode;
  let pose: PawPose | null = null;
  let pokeTime = paw.pokeTime;
  let touched = false;

  // Special posture overrides: privacy paw-over-eyes > scruffed dangle > edge-peek grip > groom face-wash > gamepad > stretch > knead
  if (i.privacyClose > 0.05 && !i.isSprite && i.peekAmount < 0.25) {
    mode = 'privacy';
  } else if (i.scruffAmount > 0.14 && !i.privacyMode) {
    mode = 'scruff';
  } else if (
    i.treatActive &&
    !i.isSprite &&
    i.peekAmount < 0.22 &&
    (i.treatPhase === 'licking' ||
      i.treatPhase === 'impatient' ||
      i.treatPhase === 'approach' ||
      i.treatPhase === 'tracking')
  ) {
    mode = 'treat';
  } else if (i.peekAmount > 0.22) {
    mode = 'peek';
  } else if (
    act &&
    act.kind === 'groom' &&
    ((act.side < 0 && paw.side === 'left') || (act.side > 0 && paw.side === 'right')) &&
    i.groomAmount > 0.08 &&
    !heldKey
  ) {
    mode = 'groom';
  } else if (i.gamepadActive && !i.isSprite && !i.privacyMode && !i.asleep) {
    mode = 'gamepad';
  } else if (i.stretchAmount > 0.10 && !heldKey && mode !== 'mouse') {
    mode = 'stretch';
  } else if (i.kneadAmount > 0.10 && !heldKey && mode !== 'mouse') {
    mode = 'knead';
  } else if (SPECIAL_MODES.has(mode)) {
    mode = heldKey ? 'poke' : 'idle';
  }
  if (SPECIAL_MODES.has(mode)) pose = mode as PawPose;

  if (mode === 'mouse') {
    pose = 'mouse';
    const stillHolding =
      i.mouseLeftDown ||
      i.mouseRightDown ||
      i.mouseMiddleDown ||
      i.padHolding ||
      now - i.lastMouseMoveAt < 2200;
    if (!stillHolding) {
      mode = heldKey ? 'poke' : 'idle';
    }
  } else if (!SPECIAL_MODES.has(mode)) {
    if (heldKey) {
      // Keep paw pressed down onto the held keycap until keyUp (Fixes #3)
      mode = 'poke';
      pose = 'held';
      pokeTime = Math.min(pokeTime + i.dt, 0.10);
      touched = true;
    } else if (mode === 'poke') {
      pokeTime += i.dt;
      if (pokeTime > 0.13) {
        if (paw.side === 'left' && (i.mouseLeftDown || i.mouseRightDown || now - i.lastMouseMoveAt < 450)) {
          mode = 'mouse';
        } else if (now - i.lastAnyKeyAt < 650 || i.heldKeyCount > 0) {
          mode = 'curled';
        } else {
          mode = 'idle';
        }
      }
    } else if (mode === 'curled') {
      if (now - i.lastAnyKeyAt > 680 && i.heldKeyCount === 0) {
        mode = 'idle';
      }
    }

    if (!pose) {
      pose = mode === 'curled' ? 'curled' : mode === 'idle' ? 'idle' : 'keep';
    }
  }

  return { side: paw.side, mode, pose: pose ?? 'keep', pokeTime, touched, heldKey };
}

// ───────────────────────────── BrainFrame.limbs projection ─────────────────────────────

/** Species-agnostic LimbMode for a 2D paw decision (see PAW_TO_LIMB_MODE in src/pet/types.ts). */
export function limbModeForPaw(d: PawDecision, ctx: { tabletActive: boolean; isSprite: boolean; treatSwatSide: -1 | 1; treatPhase: TreatPhase }): LimbMode {
  if (d.mode === 'mouse' && ctx.tabletActive && !ctx.isSprite) return 'stylus';
  if (
    d.mode === 'treat' &&
    ctx.treatPhase === 'impatient' &&
    ((ctx.treatSwatSide < 0 && d.side === 'left') || (ctx.treatSwatSide > 0 && d.side === 'right'))
  ) {
    return 'treatSwat';
  }
  return PAW_TO_LIMB_MODE[d.mode];
}

/** Build a LimbCommand, keeping `since` from the previous command while the mode is unchanged. */
export function limbCommand(
  mode: LimbMode,
  prev: LimbCommand | undefined,
  now: Ms,
  extra: { keyId?: string; pressed?: boolean },
): LimbCommand {
  const cmd: LimbCommand = { mode, since: prev && prev.mode === mode ? prev.since : now };
  if (extra.keyId !== undefined) cmd.keyId = extra.keyId;
  if (extra.pressed !== undefined) cmd.pressed = extra.pressed;
  return cmd;
}
