import { MOUSE_BUSY_MS } from './brain/tuning';
import { WAG_RATE } from './brain/wag';
import {
  KEYBOARD_LAYOUTS,
  getKeyboardLayout,
  normalizeKeyboardLayout,
  type KeySpec,
  type KeyboardLayoutId,
  formatBubbleForVk,
  resolveKeyByVk,
} from './keyboardLayout';
import type { PadPoint } from './trackpad';
import { catAudio } from './audio';
import { resolveCustomSkin, type CatSkinConfig, type ResolvedSkin } from './catSkins';
import { DaFeiYuRenderer, type DaFeiYuLayout } from './dafeiyuRenderer';
import { GAMEPAD_BTN, type GamepadInputState } from './gamepadTypes';
import type { PetInteractionEvent } from './petInteraction';
import type { TreatStatusSnapshot } from './treatTypes';
import {
  DEFAULT_TAIL_KEY_IDS,
  TAIL_KEY_PRESETS,
  type KeyboardOrientation,
  type TailKeyMode,
} from './tailKeyTypes';
import type { CatNameTagConfig } from './catNameTag';
import { CatNameTag2D } from './catNameTag2d';
import { PetRuntimeHost, type PetRuntimeInit } from './pet/runtime';
import { Spring } from './pet/spring';
import { Brain2D } from './brain/brain2d';
import type { BrainPort2D, FxCue, ImmediateIntent } from './brain/port2d';
import {
  assignKeyLimb,
  catHandBusy,
  keySplitCol,
  pointerClaim,
  pointerRelease,
  shouldUseTailForKey,
  strikeCommand,
  type PawDecision,
} from './brain/limbs2d';
import type { PawMode } from './pet/types';
import {
  KEYBOARD_HIT_HALF_HEIGHT_RATIO,
  KEYBOARD_HIT_HALF_WIDTH_RATIO,
  Scene2D,
  type KeyAnim,
  type KeyBubble,
} from './scene/scene2d';

export const LOGICAL_W = 420;
export const LOGICAL_H = 440;
export type CatBreed = 'black' | 'ragdoll' | 'dafeiyu';
export {
  DEFAULT_TAIL_KEY_IDS,
  TAIL_KEY_PRESETS,
  type KeyboardOrientation,
  type TailKeyMode,
};

export interface Vec2 {
  x: number;
  y: number;
}

interface SmearFrame {
  sx: number;
  sy: number;
  px: number;
  py: number;
  alpha: number;
}

export type CatHitZone = 'nose' | 'chin' | 'tail' | 'head' | 'body' | null;
export type PeekEdge = 'none' | 'left' | 'right';

interface PawState {
  side: 'left' | 'right';
  shoulderNormY: number; // vertical fraction along spine (0=ear tips, 1=base)
  shoulderHalfX: number;
  pos: Vec2;
  vel: Vec2;
  target: Vec2;
  mode: PawMode;
  idleWeight: number;
  curlWeight: number;
  pokeTime: number;
  impactSquash: number;
  lastActiveAt: number;
  smears: SmearFrame[];
}

function parseHexRgb(color: string): [number, number, number] | null {
  const c = color.trim();
  const hex = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
    ];
  }
  const rgb = c.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgb) {
    return [parseFloat(rgb[1]), parseFloat(rgb[2]), parseFloat(rgb[3])];
  }
  return null;
}

function blendHex(colorA: string, colorB: string, t: number): string {
  const a = parseHexRgb(colorA);
  const b = parseHexRgb(colorB);
  if (!a || !b) return colorA;
  const u = Math.max(0, Math.min(1, t));
  const r = Math.round(a[0] + (b[0] - a[0]) * u);
  const g = Math.round(a[1] + (b[1] - a[1]) * u);
  const bl = Math.round(a[2] + (b[2] - a[2]) * u);
  return `rgb(${r}, ${g}, ${bl})`;
}

function colorWithAlpha(color: string, alpha: number): string {
  const a = Math.max(0, Math.min(1, alpha));
  const c = color.trim();
  const hex = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
  }
  const rgb = c.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  if (rgb) {
    const baseA = rgb[4] !== undefined ? parseFloat(rgb[4]) : 1;
    return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${(baseA * a).toFixed(3)})`;
  }
  return c;
}

export interface CatFxParticle {
  kind: 'bang' | 'dust' | 'z' | 'heart' | 'sparkle' | 'sneeze';
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  createdAt: number;
  lifetime: number;
}

export interface IdleFidget {
  kind: 'tilt' | 'ear' | 'slowBlink' | 'look' | 'tail' | 'doze' | 'yawn' | 'stretch' | 'groom' | 'knead';
  t0: number;
  dur: number;
  side: -1 | 1;
}

// Exact measured pixel silhouette half-width profile from original video 0.3s (compact chubby sitting cat!)
// t = 0.0 (ear tips) -> t = 1.0 (bottom base flush on keyboard)
const BODY_SLICES: Array<{ t: number; hw: number }> = [
  { t: 0.12, hw: 49 }, // forehead / ear base
  { t: 0.21, hw: 56 }, // eye line
  { t: 0.30, hw: 60 }, // chubby cheeks widest
  { t: 0.38, hw: 52 }, // gentle neck indent
  { t: 0.47, hw: 54 }, // upper chest
  { t: 0.57, hw: 62 }, // mid chest
  { t: 0.68, hw: 70 }, // plump belly
  { t: 0.79, hw: 73 }, // widest soft thighs!
  { t: 0.90, hw: 69 }, // lower thigh curve
  { t: 0.97, hw: 58 }, // tapers softly inward at base!
  { t: 1.00, hw: 46 }, // cozy bottom rest
];

type RenderPacingTier = 'action' | 'ambient' | 'idle' | 'sleep';

const ACTION_RENDER_AFTER_MS = 2200;
const AMBIENT_RENDER_AFTER_MS = 1800;
const AMBIENT_FRAME_MS = 44;      // ~22.7 FPS (matches 33-45ms global cursor/mouse cadence)
const IDLE_FRAME_MS = 66;         // ~15.2 FPS (calm awake breathing & gentle tail sway)
const DEEP_SLEEP_FRAME_MS = 100;  // ~10.0 FPS (deep sleep loaf & slow floating Zzz)
// A tail pat is a one-shot gesture (lift 24px, then slap down). Replaying it for every keystroke of a typing
// burst makes the tip buzz at the keystroke rate (~18 reversals/s), so only the first key of a burst lifts off.
const TAIL_PAT_WINDUP_GAP_MS = 260;
// drawTail() blends between a near swan-neck arch and a far hip sweep over ~173px of tip travel; blending it
// per keystroke flips the whole tail silhouette, so the blend factor is smoothed instead.
const TAIL_CROSS_BLEND_RATE = 9;

export class KuroCatEngine extends PetRuntimeHost {
  /** P1/B3: desk scene (keyboard, mouse, trackpad, tablet, gamepad, props, bubbles, layout). First field on purpose: later field initialisers may read it. */
  public readonly scene2d: Scene2D = new Scene2D(this, this.runtimeParts());
  /** P1/B4a: behaviour brain (input state, mood state machine, timers, treat phase machine). Second field: the engine field initialisers after it may read it; it consumes no RNG at construction. */
  public readonly brain: Brain2D = new Brain2D(this.createBrainPort(), this.runtimeParts());
  /** Public config kept on the engine API; the value lives in the Scene (P1/B3). */
  public get keyboardLayout(): KeyboardLayoutId {
    return this.scene2d.keyboardLayout;
  }
  public set keyboardLayout(v: KeyboardLayoutId) {
    this.scene2d.keyboardLayout = v;
  }
  public get keyboardOrientation(): KeyboardOrientation {
    return this.scene2d.keyboardOrientation;
  }
  public set keyboardOrientation(v: KeyboardOrientation) {
    this.scene2d.keyboardOrientation = v;
  }
  canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId: number | null = null;
  private idleFrameTimer: number | null = null;
  private pacingTier: RenderPacingTier = 'action';
  private directRafPrevMs = 0;
  private lastRenderMs = 0;
  private lastRenderPerfMs = 0;
  private vsyncMs = 16.67;
  private vsyncSamples = 0;
  private highRefreshHits = 0;
  private gameActive = false;
  private lastActionAt = 0;
  private lastAmbientAt = 0;
  private lastTime = 0;
  elapsed = 0;

  public showKeyBubbles = true;
  public onAfterRender: (() => void) | null = null;
  public catBreed: CatBreed = 'black';
  public customSkin: ResolvedSkin | null = null;
  public setTrackpad(enabled: boolean): void {
    if (this.scene2d.pad.enabled === enabled) return;
    this.scene2d.pad.setEnabled(enabled);
    this.syncLayoutPositions();
    this.wakeAction();
  }
  public onTrackpad(points: readonly PadPoint[]): void {
    if (!this.scene2d.pad.enabled) return;
    const now = this.clock.now();
    this.scene2d.pad.setContacts(points, now);
    if (points.length) {
      this.brain.wakeCat(now, 'abrupt', false);
      this.brain.lastMouseMoveAt = now;
      this.applyPointerClaim(now);
    }
    this.wakeAction();
  }
  private renderScale = 1.0;
  chromaKeyBg: string | null = null;
  embedded = false;
  dafeiyu = new DaFeiYuRenderer(this.runtimeParts());
  readonly nameTag2d = new CatNameTag2D(this.runtimeParts());
  /**
   * Tail state. P1/B4c: the occupancy part (heldVks / patAt / releaseAt / active) is owned by the Brain
   * (`brain.tailHold`) and only exposed here as read-only accessors, changed through brain.tail*();
   * the rest (target / tip / reach / hover / tapAt / impactSquash) is the Avatar's tail animation.
   * Same keys in the same order as before, so the object reads (and hashes) exactly as it used to.
   */
  readonly catTail = ((hold: Brain2D['tailHold']) => ({
    get heldVks(): ReadonlySet<number> {
      return hold.heldVks;
    },
    targetX: 320,
    targetY: 345,
    tipX: 320,
    tipY: 250,
    reach: 0,
    hover: 0,
    tapAt: -10000,
    get patAt(): number {
      return hold.patAt;
    },
    get releaseAt(): number {
      return hold.releaseAt;
    },
    impactSquash: 0,
    get active(): boolean {
      return hold.active;
    },
  }))(this.brain.tailHold);
  private tailCrossLeft = 0;
  private lastDt = 1 / 60;
  public onTreatUpdate: ((status: TreatStatusSnapshot) => void) | null = null;
  public setRenderScale(scale: number): void {
    this.renderScale = Math.max(0.2, Math.min(1.5, scale));
    this.wakeAction();
  }

  public setChromaKeyBg(hex: string | null): void {
    const next = typeof hex === 'string' && hex.trim() ? hex.trim() : null;
    if (this.chromaKeyBg === next) return;
    this.chromaKeyBg = next;
    this.scene2d.kbCacheKey = '';
    this.wakeAction();
  }

  // ---- Interactive "喂猫条" (Churu Cat Treat) Public API & 2D Engine ----

  getTreatMouth2D(): { x: number; y: number } {
    if (this.catBreed === 'dafeiyu') {
      return { x: this.scene2d.catCenterX, y: this.scene2d.catTopY + this.scene2d.catHeight * 0.44 };
    }
    const headPt = this.spinePoint(0.24, Math.sin(this.brain.breathPhase));
    return {
      x: headPt.x + this.faceTurnX * 0.72,
      y: headPt.y + 19,
    };
  }

  public getLogicalSize(): { w: number; h: number } {
    return { w: this.scene2d.logicalW, h: this.scene2d.logicalH };
  }

  public setTailPickerActive(active: boolean, selection?: ReadonlySet<string>): void {
    this.scene2d.tailPickerActive = Boolean(active);
    this.scene2d.tailPickerSelection = this.scene2d.tailPickerActive ? selection ?? null : null;
    if (!this.scene2d.tailPickerActive) {
      this.scene2d.tailPickerHoverId = null;
    }
    this.wakeAction();
  }

  public setTailPickerHover(specId: string | null): void {
    if (this.scene2d.tailPickerHoverId !== specId) {
      this.scene2d.tailPickerHoverId = specId;
      this.wakeAction();
    }
  }

  public previewTailTap(specId: string): void {
    const layout = getKeyboardLayout(this.scene2d.keyboardLayout);
    const spec = layout.keys.find((k) => k.id === specId);
    if (!spec) return;
    const now = this.clock.now();
    this.brain.wakeCat(now);
    const anim = this.scene2d.keyAnims.get(spec.id);
    if (anim) {
      anim.pressAmount = 1;
      anim.lastHitAt = now;
    }
    const targetPt = this.scene2d.getTailTargetPoint(spec);
    if (this.catBreed === 'dafeiyu') {
      this.dafeiyu.triggerTailPreview(targetPt, this.buildDaFeiYuLayout());
      return;
    }
    if (!this.catTail.active && this.catTail.reach < 0.08) {
      const hipRight = this.spinePoint(0.84, 0);
      this.catTail.tipX = hipRight.x + 126;
      this.catTail.tipY = hipRight.y - 37;
    }
    this.brain.tailPat(now, now + 220);
    this.catTail.targetX = targetPt.x;
    this.catTail.targetY = targetPt.y;
    this.catTail.tapAt = now;
    this.catTail.impactSquash = 1.0;
    this.scene2d.kbBounce = Math.min(1, this.scene2d.kbBounce + 0.35);
    this.squashSpring.kick(0.9);
  }

  getViewportTransform(): { offsetX: number; offsetY: number; uniformScale: number } {
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    if (this.embedded) {
      const baseFit = Math.min((cw * 0.86) / this.scene2d.logicalW, (ch * 0.86) / this.scene2d.logicalH);
      const effectiveMul =
        this.renderScale <= 1.0 ? this.renderScale : 1.0 + (this.renderScale - 1.0) * 0.30;
      const uniformScale = baseFit * effectiveMul;
      const drawW = this.scene2d.logicalW * uniformScale;
      const drawH = this.scene2d.logicalH * uniformScale;
      return {
        offsetX: (cw - drawW) * 0.5,
        offsetY: (ch - drawH) * 0.52,
        uniformScale,
      };
    }
    const cssW = Math.max(1, window.innerWidth);
    const dpr = cw / cssW;
    const fitScale = Math.min(cw / this.scene2d.logicalW, ch / this.scene2d.logicalH);
    const uniformScale = Math.min(fitScale, this.renderScale * dpr);
    const drawW = this.scene2d.logicalW * uniformScale;
    const drawH = this.scene2d.logicalH * uniformScale;
    return {
      offsetX: cw - drawW,
      offsetY: ch - drawH,
      uniformScale,
    };
  }

  public getKeyboardClientBounds(): DOMRect {
    const rect = this.canvas.getBoundingClientRect();
    const { offsetX, offsetY, uniformScale } = this.getViewportTransform();
    const scaleX = rect.width / this.canvas.width;
    const scaleY = rect.height / this.canvas.height;
    const sin = Math.abs(Math.sin(this.scene2d.kbTiltRad));
    const cos = Math.abs(Math.cos(this.scene2d.kbTiltRad));
    const halfWidth = this.scene2d.kbWidth * KEYBOARD_HIT_HALF_WIDTH_RATIO;
    const halfHeight = this.scene2d.kbHeight * KEYBOARD_HIT_HALF_HEIGHT_RATIO;
    const boundX = (halfWidth * cos + halfHeight * sin) * uniformScale;
    const boundY = (halfWidth * sin + halfHeight * cos) * uniformScale;
    const centerX = offsetX + this.scene2d.kbCenterX * uniformScale;
    const centerY = offsetY + this.scene2d.kbCenterY * uniformScale;
    return new DOMRect(
      rect.left + (centerX - boundX) * scaleX,
      rect.top + (centerY - boundY) * scaleY,
      2 * boundX * scaleX,
      2 * boundY * scaleY,
    );
  }

  public hitTestKeyAtClientPoint(clientX: number, clientY: number): KeySpec | null {
    if (
      !this.scene2d.tailPickerActive &&
      (this.brain.privacyMode || this.scene2d.gamepadActive || this.brain.peekAmount > 0.35 || this.brain.isDragging)
    ) {
      return null;
    }
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return null;
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    const canvasX = (clientX - rect.left) * scaleX;
    const canvasY = (clientY - rect.top) * scaleY;
    const { offsetX, offsetY, uniformScale } = this.getViewportTransform();
    if (uniformScale <= 0.001) return null;

    const lx = (canvasX - offsetX) / uniformScale;
    const ly = (canvasY - offsetY) / uniformScale;

    return this.scene2d.hitTestKeyLogical(lx, ly);
  }

  public clientToLogical(clientX: number, clientY: number): Vec2 | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return null;
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    const canvasX = (clientX - rect.left) * scaleX;
    const canvasY = (clientY - rect.top) * scaleY;
    const { offsetX, offsetY, uniformScale } = this.getViewportTransform();
    if (uniformScale <= 0.001) return null;
    const rawX = (canvasX - offsetX) / uniformScale;
    const rawY = (canvasY - offsetY) / uniformScale;
    if (this.brain.peekAmount > 0.01) {
      // Inverse of peek render transform: translate(pivot+tx, pivot+ty) * rotate(rot) * translate(-pivot)
      const { tx, ty, rot, pivotX, pivotY } = this.peekTransform;
      const dx = rawX - (pivotX + tx);
      const dy = rawY - (pivotY + ty);
      const cos = Math.cos(-rot);
      const sin = Math.sin(-rot);
      return {
        x: pivotX + dx * cos - dy * sin,
        y: pivotY + dx * sin + dy * cos,
      };
    }
    return { x: rawX, y: rawY };
  }

  private getDafeiyuPivotX(): number {
    return this.scene2d.keyboardLayout === '108' ? 268 : this.scene2d.keyboardLayout === '98' ? 232 : 192;
  }

  computePeekTransform2D(): { tx: number; ty: number; rot: number; pivotX: number; pivotY: number } {
    const p = Math.max(0, Math.min(1, this.brain.peekAmount));
    const isDafeiyu = this.catBreed === 'dafeiyu';
    const headY = this.scene2d.catTopY + 0.24 * this.scene2d.catHeight;
    const pivotX = isDafeiyu ? this.getDafeiyuPivotX() : this.scene2d.catCenterX;
    const pivotY = isDafeiyu ? 176 : headY;
    if (p <= 0.001) {
      return { tx: 0, ty: 0, rot: 0, pivotX, pivotY };
    }
    const { offsetX, offsetY, uniformScale } = this.getViewportTransform();
    const s = Math.max(0.001, uniformScale);
    const leftEdge = -offsetX / s;
    const rightEdge = (this.canvas.width - offsetX) / s;
    const topEdge = -offsetY / s;
    const bottomEdge = (this.canvas.height - offsetY) / s;
    const midY = (topEdge + bottomEdge) * 0.5;
    const extraPop = this.brain.peekHover * 14;
    const edgeInset = isDafeiyu ? 64 : 44;
    const tiltRad = isDafeiyu ? 1.18 : 1.28;

    let goalTx = 0;
    let goalTy = 0;
    let goalRot = 0;
    if (this.brain.peekVisualEdge === 'left') {
      // Sideways wall-peek from the left edge: torso tucks cleanly off-edge, ONLY head, BOTH ears/hood & gripping paws/hands show!
      goalTx = leftEdge + edgeInset + extraPop - pivotX;
      goalTy = midY - pivotY;
      goalRot = tiltRad;
    } else {
      // Mirrored sideways wall-peek from the right edge!
      goalTx = rightEdge - edgeInset - extraPop - pivotX;
      goalTy = midY - pivotY;
      goalRot = -tiltRad;
    }
    return {
      tx: goalTx * p,
      ty: goalTy * p,
      rot: goalRot * p,
      pivotX,
      pivotY,
    };
  }

  /** Transform a cat-local logical point into visible viewport CSS pixels (accounts for peek edge transform). */
  public logicalToCssPoint(lx: number, ly: number): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return null;
    let vx = lx;
    let vy = ly;
    if (this.brain.peekAmount > 0.01) {
      const { tx, ty, rot, pivotX, pivotY } = this.peekTransform;
      const dx = lx - pivotX;
      const dy = ly - pivotY;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      vx = pivotX + tx + dx * cos - dy * sin;
      vy = pivotY + ty + dx * sin + dy * cos;
    }
    const { offsetX, offsetY, uniformScale } = this.getViewportTransform();
    const cx = offsetX + vx * uniformScale;
    const cy = offsetY + vy * uniformScale;
    return {
      x: (cx / Math.max(1, this.canvas.width)) * rect.width,
      y: (cy / Math.max(1, this.canvas.height)) * rect.height,
    };
  }

  public getCatHitZonesLogical(): {
    nose: { x: number; y: number; rx: number; ry: number };
    chin: { x: number; y: number; rx: number; ry: number };
    head: { x: number; y: number; rx: number; ry: number };
    body: { x: number; y: number; rx: number; ry: number };
    tailPts: Vec2[];
  } {
    if (this.catBreed === 'dafeiyu') {
      const pivotX = this.getDafeiyuPivotX();
      return {
        nose: { x: pivotX, y: 204, rx: 18, ry: 15 },
        chin: { x: pivotX, y: 232, rx: 32, ry: 18 },
        head: { x: pivotX, y: 176, rx: 94, ry: 104 },
        body: { x: pivotX, y: 288, rx: 74, ry: 60 },
        tailPts: [],
      };
    }
    const breath = Math.sin(this.brain.breathPhase) * (1.0 + this.brain.sleepAmount * 0.65);
    const headPt = this.spinePoint(0.24, breath);
    const wShift = this.faceTurnX * 0.72;
    const cos = Math.cos(this.headTilt);
    const sin = Math.sin(this.headTilt);
    const rotHead = (lx: number, ly: number): Vec2 => ({
      x: headPt.x + lx * cos - ly * sin,
      y: headPt.y + lx * sin + ly * cos,
    });
    const noseC = rotHead(wShift, 11);
    const chinC = rotHead(wShift * 0.75, 41);
    const headC = rotHead(0, -14);
    const torsoC = this.spinePoint(0.72, breath);
    return {
      nose: { x: noseC.x, y: noseC.y, rx: 34, ry: 28 },
      chin: { x: chinC.x, y: chinC.y, rx: 35, ry: 19 },
      head: { x: headC.x, y: headC.y, rx: 58, ry: 38 },
      body: { x: torsoC.x, y: torsoC.y, rx: 68, ry: 56 },
      tailPts: this.liveTailCurvePts,
    };
  }

  public hitTestCatZoneLogical(lx: number, ly: number): CatHitZone {
    if (this.catBreed === 'dafeiyu') {
      if (this.brain.peekAmount > 0.35) {
        const pivotX = this.getDafeiyuPivotX();
        const pivotY = 176;
        const dx = (lx - pivotX) / 94;
        const dy = (ly - pivotY) / 104;
        if (dx * dx + dy * dy <= 1.0) {
          return 'head';
        }
      }
      return null;
    }
    const z = this.getCatHitZonesLogical();
    const inEllipse = (c: { x: number; y: number; rx: number; ry: number }) => {
      const dx = (lx - c.x) / c.rx;
      const dy = (ly - c.y) / c.ry;
      return dx * dx + dy * dy <= 1.0;
    };
    if (inEllipse(z.nose)) return 'nose';
    if (this.brain.peekAmount < 0.55 && z.tailPts.length > 0) {
      const hitPts = (pts: readonly Vec2[], rad: number) => {
        for (let i = 0; i < pts.length; i++) {
          const pt = pts[i];
          if (Math.hypot(lx - pt.x, ly - pt.y) <= rad) return true;
          if (i > 0) {
            const prev = pts[i - 1];
            const dx = pt.x - prev.x;
            const dy = pt.y - prev.y;
            const lenSq = dx * dx + dy * dy;
            const proj = lenSq > 1e-4 ? Math.max(0, Math.min(1, ((lx - prev.x) * dx + (ly - prev.y) * dy) / lenSq)) : 0;
            if (Math.hypot(lx - (prev.x + dx * proj), ly - (prev.y + dy * proj)) <= rad) return true;
          }
        }
        return false;
      };
      if (
        hitPts(z.tailPts, 36) ||
        (this.brain.tailLastPokePts.length > 0 && this.clock.now() - this.brain.tailLastPokeAt < 3000 && hitPts(this.brain.tailLastPokePts, 42))
      ) {
        return 'tail';
      }
    }
    if (inEllipse(z.chin)) return 'chin';
    if (inEllipse(z.head)) return 'head';
    if (inEllipse(z.body)) return 'body';
    return null;
  }

  public hitTestCatZoneAtClientPoint(clientX: number, clientY: number): CatHitZone {
    const pt = this.clientToLogical(clientX, clientY);
    if (!pt) return null;
    return this.hitTestCatZoneLogical(pt.x, pt.y);
  }

  public setNameTag(config: Partial<CatNameTagConfig>): void {
    this.nameTag2d.setConfig(config);
    this.wakeAction();
  }

  public getNameTagConfig(): Readonly<CatNameTagConfig> {
    return this.nameTag2d.getConfig();
  }

  public hitTestNameTagAtClientPoint(clientX: number, clientY: number): boolean {
    const pt = this.clientToLogical(clientX, clientY);
    if (!pt) return false;
    return this.nameTag2d.hitTestLogical(pt.x, pt.y);
  }

  public onCatTapAtClientPoint(clientX: number, clientY: number): CatHitZone {
    const zone = this.hitTestCatZoneAtClientPoint(clientX, clientY);
    if (!zone || this.brain.privacyMode) return zone;
    this.brain.applyRemoteTap(zone);
    return zone;
  }

  /** Gathers the inputs for the Brain's tail-as-third-hand choice (src/brain/limbs2d.ts). */
  private shouldUseTailForKey(
    spec: KeySpec,
    targetPoint: Vec2,
    activelyMousing: boolean,
    prevAnyKeyAt: number,
    now: number,
  ): boolean {
    return shouldUseTailForKey({
      tailKeyMode: this.brain.tailKeyMode,
      // 拍板 13: no tail while grumpy. 大肥鱼 is left exactly as it was (its grumpy look is P2).
      isCross: this.catBreed === 'dafeiyu' ? false : this.brain.isCross,
      tailKeyIdSet: this.brain.tailKeyIdSet,
      specId: spec.id,
      keyX: targetPoint.x,
      edgeThresholdX: () => this.scene2d.edgeTailThresholdX(),
      activelyMousing,
      busy: () =>
        this.catBreed === 'dafeiyu'
          ? this.dafeiyu.getHandBusyState(now)
          : catHandBusy(this.brain.heldKeys.values(), this.rightPaw, now),
      typingEnergy: this.brain.typingEnergy,
      prevAnyKeyAt,
      recentKeyCount: this.brain.recentKeyTimes.length,
      now,
    });
  }

  /** Avatar side of a pointer claim: the Brain picks the paw + mode, the paw records the touch. */
  private applyPointerClaim(now: number): PawState {
    const claim = pointerClaim();
    const paw = claim.side === 'left' ? this.leftPaw : this.rightPaw;
    paw.mode = claim.mode;
    paw.lastActiveAt = now;
    return paw;
  }

  private syncLayoutPositions(): void {
    const isBigFish = this.catBreed === 'dafeiyu';
    this.scene2d.syncLayoutPositions(isBigFish);
    this.peekTransform = this.computePeekTransform2D();
  }

  private resolveAppearance(
    breedId: string,
    skin?: CatSkinConfig | null,
  ): { breed: CatBreed; customSkin: ResolvedSkin | null; species: 'cat' | 'other' } {
    if (breedId === 'dafeiyu') {
      return { breed: 'dafeiyu', customSkin: null, species: 'other' };
    }
    if ((breedId === 'black' || breedId === 'ragdoll') && (!skin || skin.builtin)) {
      return { breed: breedId, customSkin: null, species: 'cat' };
    }
    if (skin) {
      const resolved = resolveCustomSkin(skin);
      return { breed: 'black', customSkin: resolved, species: 'cat' };
    }
    return { breed: 'black', customSkin: null, species: 'cat' };
  }

  public setCatAppearance(breedId: string, skin?: CatSkinConfig | null): void {
    if (breedId !== 'dafeiyu' && this.catBreed === 'dafeiyu') {
      this.dafeiyu.releaseSprites();
    }
    const resolved = this.resolveAppearance(breedId, skin);
    this.catBreed = resolved.breed;
    this.customSkin = resolved.customSkin;
    if (resolved.breed === 'dafeiyu') {
      catAudio.setPurrIntensity(0);
      if (this.brain.treatActive) {
        this.brain.stopTreatMode();
      }
    }
    this.syncLayoutPositions();
    this.wakeAction();
  }

  public setHeadphones(active: boolean): void {
    const next = Boolean(active);
    if (next !== this.headphonesOn) {
      this.headphonesOn = next;
      if (next) {
        this.headsetSpring.v += 2.2;
      }
      this.wakeAction();
    }
  }

  public setTabletActive(active: boolean): void {
    const next = Boolean(active);
    if (next !== this.scene2d.tabletActive) {
      this.scene2d.tabletActive = next;
      if (!next) {
        this.scene2d.tabletStrokes.length = 0;
        this.scene2d.tabletWasDrawing = false;
      }
      this.wakeAction();
    }
  }

  public setMouseVisible(visible: boolean): void {
    const next = Boolean(visible);
    if (this.scene2d.mouseVisible === next) return;
    this.scene2d.mouseVisible = next;
    if (!next) {
      this.brain.mouseLeftDown = false;
      this.brain.mouseRightDown = false;
      this.brain.mouseMiddleDown = false;
      this.scene2d.mouseLeftPress = 0;
      this.scene2d.mouseRightPress = 0;
      this.scene2d.mouseMiddlePress = 0;
      this.scene2d.mouseScrollFlash = 0;
      this.brain.lastMouseMoveAt = -10000;
      this.brain.lastMouseClickAt = -10000;
      this.scene2d.mouseBadges.length = 0;
      const released = pointerRelease(this.leftPaw);
      if (released) {
        this.leftPaw.mode = released;
      }
    }
    this.syncLayoutPositions();
    this.wakeAction();
  }

  public setGamepadActive(active: boolean): void {
    const next = Boolean(active);
    if (next !== this.scene2d.gamepadActive) {
      this.scene2d.gamepadActive = next;
      if (!next) {
        this.scene2d.gpTarget = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, buttons: 0 };
        this.scene2d.gpInputLive = false;
        this.scene2d.gpLastButtons = 0;
        this.scene2d.gpLastLtActive = false;
        this.scene2d.gpLastRtActive = false;
        this.scene2d.gpBounce = 0;
        this.scene2d.gpTapL = 0;
        this.scene2d.gpTapR = 0;
        this.brain.gpTailWasActive = false;
        this.brain.tailRetractIfFree();
      } else {
        this.squashSpring.kick(1.2);
      }
      this.wakeAction();
    }
  }

  public onGamepadState(state: GamepadInputState): void {
    const lx = Math.max(-1, Math.min(1, Number(state.lx) || 0));
    const ly = Math.max(-1, Math.min(1, Number(state.ly) || 0));
    const rx = Math.max(-1, Math.min(1, Number(state.rx) || 0));
    const ry = Math.max(-1, Math.min(1, Number(state.ry) || 0));
    const lt = Math.max(0, Math.min(1, Number(state.lt) || 0));
    const rt = Math.max(0, Math.min(1, Number(state.rt) || 0));
    const buttons = (Number(state.buttons) || 0) & 0xffff;
    this.scene2d.gpTarget = { active: state.active, lx, ly, rx, ry, lt, rt, buttons };

    const hasInput =
      buttons !== 0 ||
      Math.abs(lx) >= 0.04 ||
      Math.abs(ly) >= 0.04 ||
      Math.abs(rx) >= 0.04 ||
      Math.abs(ry) >= 0.04 ||
      lt >= 0.04 ||
      rt >= 0.04;
    this.scene2d.gpInputLive = hasInput;
    const newlyPressed = buttons & ~this.scene2d.gpLastButtons;
    const ltNow = lt > 0.18;
    const rtNow = rt > 0.18;
    const ltNew = ltNow && !this.scene2d.gpLastLtActive;
    const rtNew = rtNow && !this.scene2d.gpLastRtActive;
    this.scene2d.gpLastButtons = buttons;
    this.scene2d.gpLastLtActive = ltNow;
    this.scene2d.gpLastRtActive = rtNow;
    if ((newlyPressed & (GAMEPAD_BTN.A | GAMEPAD_BTN.B | GAMEPAD_BTN.X | GAMEPAD_BTN.Y | GAMEPAD_BTN.RB)) !== 0 || rtNew) {
      this.scene2d.gpTapL = 1;
      this.scene2d.gpBounce = Math.min(1, this.scene2d.gpBounce + 0.55);
      this.leftPaw.impactSquash = Math.max(this.leftPaw.impactSquash, 0.72);
    }
    if ((newlyPressed & (GAMEPAD_BTN.UP | GAMEPAD_BTN.DOWN | GAMEPAD_BTN.LEFT | GAMEPAD_BTN.RIGHT | GAMEPAD_BTN.LB)) !== 0 || ltNew) {
      this.scene2d.gpTapR = 1;
      this.scene2d.gpBounce = Math.min(1, this.scene2d.gpBounce + 0.55);
      this.rightPaw.impactSquash = Math.max(this.rightPaw.impactSquash, 0.72);
    }
    if (hasInput) {
      const now = this.clock.now();
      this.scene2d.gpLastInputAt = now;
      this.brain.wakeCat(now, 'gentle');
      if (newlyPressed !== 0 || ltNew || rtNew) {
        this.squashSpring.kick(0.75);
      }
      this.wakeAction(now);
    }
  }

  public setKeyboardConfig(layout: KeyboardLayoutId, orientation: KeyboardOrientation, white = false): void {
    this.scene2d.whiteKeyboard = white && layout === 'macbook';
    const nextLayout: KeyboardLayoutId = normalizeKeyboardLayout(layout);
    const nextOrientation: KeyboardOrientation = orientation === 'viewer' ? 'viewer' : 'cat';
    const layoutChanged = this.scene2d.keyboardLayout !== nextLayout;
    this.scene2d.keyboardLayout = nextLayout;
    this.scene2d.keyboardOrientation = nextOrientation;

    this.syncLayoutPositions();

    if (layoutChanged) {
      for (const anim of this.scene2d.keyAnims.values()) {
        anim.pressed = false;
        anim.pressAmount = 0;
      }
      this.brain.heldKeys.clear();
      this.brain.tailClearHolds();
      this.leftPaw.pos = { x: this.scene2d.catCenterX - 18, y: this.scene2d.catBaseY };
      this.leftPaw.target = { x: this.scene2d.catCenterX - 18, y: this.scene2d.catBaseY };
      this.rightPaw.pos = { x: this.scene2d.catCenterX + 18, y: this.scene2d.catBaseY };
      this.rightPaw.target = { x: this.scene2d.catCenterX + 18, y: this.scene2d.catBaseY };
    }
    this.wakeAction();
  }

  private buildDaFeiYuLayout(): DaFeiYuLayout {
    const mx = this.scene2d.mouseBaseX + this.scene2d.mouseOffsetX;
    const my = this.scene2d.mouseBaseY + this.scene2d.mouseOffsetY;
    // Mouse always stays cat-facing (#92) even when keyboard faces the viewer
    const localBtnX = this.brain.mouseLeftDown ? -6.5 : this.brain.mouseRightDown ? 6.5 : 0;
    const localBtnY = -10.5;
    const ang = this.scene2d.kbTiltRad + Math.PI;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const padPoint = this.scene2d.padWorldPoint();
    let cursorPt: { x: number; y: number } | null = null;
    if (this.brain.hasPointerPosition) {
      const rawX = this.brain.cursorRelX * this.scene2d.logicalW;
      const rawY = this.brain.cursorRelY * this.scene2d.logicalH;
      if (this.brain.peekAmount > 0.01) {
        const { tx, ty, rot, pivotX, pivotY } = this.peekTransform;
        const dx = rawX - (pivotX + tx);
        const dy = rawY - (pivotY + ty);
        const cos = Math.cos(-rot);
        const sin = Math.sin(-rot);
        cursorPt = {
          x: pivotX + dx * cos - dy * sin,
          y: pivotY + dx * sin + dy * cos,
        };
      } else {
        cursorPt = { x: rawX, y: rawY };
      }
    }
    return {
      logicalW: this.scene2d.logicalW,
      kbCenterX: this.scene2d.kbCenterX,
      kbCenterY: this.scene2d.kbCenterY,
      kbWidth: this.scene2d.kbWidth,
      kbHeight: this.scene2d.kbHeight,
      kbTiltRad: this.scene2d.kbTiltRad,
      mouseBtnX: this.scene2d.pad.enabled && !this.scene2d.tabletActive ? padPoint.x : mx + localBtnX * c - localBtnY * s,
      mouseBtnY: this.scene2d.pad.enabled && !this.scene2d.tabletActive ? padPoint.y : my + localBtnX * s + localBtnY * c,
      cursor: cursorPt,
      mouseNX: this.brain.lastMouseNX,
      mouseLeft: this.scene2d.mouseVisible ? this.brain.mouseLeftDown : false,
      mouseRight: this.scene2d.mouseVisible ? this.brain.mouseRightDown : false,
      mouseActiveAt: this.scene2d.mouseVisible ? this.brain.lastMouseMoveAt : -10000,
      mouseClickAt: this.scene2d.mouseVisible ? this.brain.lastMouseClickAt : -10000,
      petEnergy: this.brain.petEnergy,
      privacyMode: this.brain.privacyMode,
      privacyTypingAt: this.brain.privacyTypingAt,
      is108: this.scene2d.keyboardLayout === '108',
      keyboardLayout: this.scene2d.keyboardLayout,
      peekAmount: Math.max(0, Math.min(1, this.brain.peekAmount)),
    };
  }

  private eyeLookX = 0;
  private eyeLookY = 0;
  faceTurnX = 0;

  // Staggered 240Hz spring hierarchy: eyes fastest (9.5Hz near-critically damped -> liquid silky!) -> ears (5.2Hz) -> head (2.6Hz) -> spine (1.9Hz)
  private eyeXSpring = new Spring(0, 9.5, 0.96);
  private eyeYSpring = new Spring(0, 9.5, 0.96);
  earPerkSpring = new Spring(0, 5.2, 0.36);
  headTiltSpring = new Spring(0, 2.6, 0.62);
  private faceTurnSpring = new Spring(0, 2.9, 0.74);
  private spineLeanSpring = new Spring(0, 1.9, 0.72);
  private hunchSpring = new Spring(0, 2.0, 0.68);
  squashSpring = new Spring(0, 2.6, 0.54);
  deskHopSpring = new Spring(0, 9.2, 0.34);
  private headsetSpring = new Spring(0, 5.4, 0.70);
  private headphonesOn = false;

  nextZAt = 0;
  thumpPhase = 0;
  private thumpLift = 0;
  private thumpLash = 0;
  private lastSlamAt = -10000;
  deskHopY = 0;
  fxParticles: CatFxParticle[] = [];

  liveTailCurvePts: Vec2[] = [];

  peekTransform = { tx: 0, ty: 0, rot: 0, pivotX: 196, pivotY: 136 };

  // Spine-shear deformation state (exact measured flexible cat spine + playful typing body/head sway!)
  private spineLean = 0;    // -1 (mouse lean: head shifts -46px left while hips stay anchored!) .. +1
  private headTilt = 0;
  private typingHunch = 0;  // 0..1 lowers head & rounds posture slightly when typing
  private typingSway = 0;   // -1..+1 lively left-right torso & head sway while typing!
  private typingSwayVel = 0;
  private typingGroovePhase = 0;
  private lastKeyBias = 0;
  private strikeRock = 0;
  private strikeRockVel = 0;
  private bodyBob = 0;
  // Blinking, petting, ear micro-twitch, typing rhythm
  private nextBlinkAt = 2.8;
  private blinkProgress = 0;
  private isBlinking = false;

  earTwitchLeft = 0;
  earTwitchRight = 0;
  // Paws & continuous held-key tracking (Fixes #3)
  leftPaw: PawState;
  private rightPaw: PawState;
  private fpsCap = 0;
  private sleepTrimSent = false;
  public onDeepSleep: (() => void) | null = null;
  public onInteractionSync: ((ev: PetInteractionEvent) => void) | null = null;

  public setFpsCap(cap: number): void {
    this.fpsCap = cap === 30 ? 30 : cap === 60 ? 60 : 0;
  }

  constructor(canvas: HTMLCanvasElement, options?: { embedded?: boolean; runtime?: PetRuntimeInit }) {
    super(options?.runtime);
    this.canvas = canvas;
    this.embedded = Boolean(options?.embedded);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D canvas context');
    this.ctx = ctx;

    for (const layout of Object.values(KEYBOARD_LAYOUTS)) {
      for (const k of layout.keys) {
        if (!this.scene2d.keyAnims.has(k.id)) {
          this.scene2d.keyAnims.set(k.id, { pressed: false, pressAmount: 0, lastHitAt: -10000 });
        }
      }
    }

    this.leftPaw = {
      side: 'left',
      shoulderNormY: 0.65,
      shoulderHalfX: -43,
      pos: { x: this.scene2d.catCenterX - 18, y: this.scene2d.catBaseY },
      vel: { x: 0, y: 0 },
      target: { x: this.scene2d.catCenterX - 18, y: this.scene2d.catBaseY },
      mode: 'idle',
      idleWeight: 1,
      curlWeight: 0,
      pokeTime: 1,
      impactSquash: 0,
      lastActiveAt: -10000,
      smears: [],
    };

    this.rightPaw = {
      side: 'right',
      shoulderNormY: 0.65,
      shoulderHalfX: 43,
      pos: { x: this.scene2d.catCenterX + 18, y: this.scene2d.catBaseY },
      vel: { x: 0, y: 0 },
      target: { x: this.scene2d.catCenterX + 18, y: this.scene2d.catBaseY },
      mode: 'idle',
      idleWeight: 1,
      curlWeight: 0,
      pokeTime: 1,
      impactSquash: 0,
      lastActiveAt: -10000,
      smears: [],
    };

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  public resize(): void {
    const dpr = Math.min(2, Math.max(window.devicePixelRatio || 1, 1));
    const parent = this.canvas.parentElement;
    const cssW = Math.max(
      1,
      this.embedded
        ? (this.canvas.clientWidth || 420)
        : (parent?.clientWidth || this.canvas.clientWidth || window.innerWidth),
    );
    const cssH = Math.max(
      1,
      this.embedded
        ? (this.canvas.clientHeight || 440)
        : (parent?.clientHeight || this.canvas.clientHeight || window.innerHeight),
    );
    const nextW = Math.round(cssW * dpr);
    const nextH = Math.round(cssH * dpr);
    if (this.canvas.width !== nextW || this.canvas.height !== nextH) {
      this.canvas.width = nextW;
      this.canvas.height = nextH;
    }
    this.wakeAction();
  }

  public start(): void {
    if (this.rafId !== null || this.idleFrameTimer !== null) return;
    const now = this.clock.now();
    this.lastTime = now;
    this.lastActionAt = now;
    this.lastAmbientAt = now;
    this.lastRenderMs = 0;
    this.lastRenderPerfMs = 0;
    this.directRafPrevMs = 0;
    this.pacingTier = 'action';
    this.rafId = this.timers.requestFrame(this.renderFrame);
  }

  public stop(): void {
    if (this.rafId !== null) this.timers.cancelFrame(this.rafId);
    if (this.idleFrameTimer !== null) this.timers.clearTimeout(this.idleFrameTimer);
    this.rafId = null;
    this.idleFrameTimer = null;
    this.pacingTier = 'action';
    this.directRafPrevMs = 0;
    this.lastRenderMs = 0;
    this.lastRenderPerfMs = 0;
  }

  public releaseCachedResources(): void {
    this.dafeiyu.releaseSprites();
    if (this.scene2d.kbCacheCanvas) {
      this.scene2d.kbCacheCanvas.width = 0;
      this.scene2d.kbCacheCanvas.height = 0;
      this.scene2d.kbCacheCanvas = null;
      this.scene2d.kbCacheKey = '';
    }
    this.canvas.width = 0;
    this.canvas.height = 0;
  }

  public setGameActive(active: boolean): void {
    const next = Boolean(active);
    if (this.gameActive === next) return;
    this.gameActive = next;
    if (!next && this.idleFrameTimer !== null && this.pacingTier === 'action') {
      this.timers.clearTimeout(this.idleFrameTimer);
      this.idleFrameTimer = null;
      this.rafId = this.timers.requestFrame(this.renderFrame);
    }
  }

  private computePacingTier(now: number): RenderPacingTier {
    const wakeElapsed = now - this.brain.wakeAt;
    const peekTransitioning =
      this.brain.peekPreviewEdge !== 'none'
        ? Math.abs(this.brain.peekAmount - 0.90) > 0.02 || Math.abs(this.brain.peekSpring.v) > 0.02
        : (this.brain.peekAmount > 0.01 && this.brain.peekAmount < 0.99) || Math.abs(this.brain.peekSpring.v) > 0.02;
    // Keep 60 FPS through paw retraction and idle/curl blend so mouse->idle never freezes mid-fade (#126)
    const pawAnimating =
      (this.leftPaw.idleWeight > 0.01 && this.leftPaw.idleWeight < 0.99) ||
      (this.rightPaw.idleWeight > 0.01 && this.rightPaw.idleWeight < 0.99) ||
      (this.leftPaw.curlWeight > 0.01 && this.leftPaw.curlWeight < 0.99) ||
      (this.rightPaw.curlWeight > 0.01 && this.rightPaw.curlWeight < 0.99) ||
      this.leftPaw.smears.length > 0 ||
      this.rightPaw.smears.length > 0 ||
      Math.hypot(this.leftPaw.pos.x - this.leftPaw.target.x, this.leftPaw.pos.y - this.leftPaw.target.y) > 1.5 ||
      Math.hypot(this.rightPaw.pos.x - this.rightPaw.target.x, this.rightPaw.pos.y - this.rightPaw.target.y) > 1.5;
    const hasActiveAction =
      now - this.lastActionAt < ACTION_RENDER_AFTER_MS ||
      pawAnimating ||
      this.brain.heldKeys.size > 0 ||
      this.catTail.heldVks.size > 0 ||
      this.catTail.reach > 0.02 ||
      this.brain.mouseLeftDown ||
      this.brain.mouseRightDown ||
      this.brain.mouseMiddleDown ||
      this.scene2d.tabletStrokes.length > 0 ||
      (this.scene2d.gamepadActive && (this.scene2d.gpInputLive || now - this.scene2d.gpLastInputAt < 1200)) ||
      this.scene2d.bubbles.length > 0 ||
      this.scene2d.mouseBadges.length > 0 ||
      this.brain.petEnergy > 0.12 ||
      this.brain.isCross ||
      this.brain.crossAmount > 0.03 ||
      now < this.brain.curiousUntil ||
      this.brain.curiousAmount > 0.02 ||
      this.brain.isDragging ||
      now < this.brain.scruffDemoUntil ||
      this.brain.scruffAmount > 0.02 ||
      this.brain.dizzyAmount > 0.02 ||
      this.brain.boopAmount > 0.02 ||
      this.brain.chinAmount > 0.02 ||
      this.brain.tailRecoil > 0.02 ||
      this.brain.tailGlanceAmount > 0.02 ||
      this.brain.tailYowlAmount > 0.02 ||
      this.brain.treatActive ||
      this.brain.treatPopScale > 0.01 ||
      this.brain.treatBlissAmt > 0.01 ||
      peekTransitioning ||
      (this.brain.sleepAmount > 0.02 && this.brain.sleepAmount < 0.98) ||
      (this.brain.privacyClose > 0.01 && this.brain.privacyClose < 0.99) ||
      (this.brain.privacyMode && now - this.brain.privacyTypingAt < 450) ||
      (wakeElapsed >= 0 && wakeElapsed < 650) ||
      Math.abs(this.deskHopY) > 0.15 ||
      Math.abs(this.headsetSpring.v) > 0.02 ||
      Math.abs(this.headsetSpring.x - (this.headphonesOn ? 1 : 0)) > 0.01 ||
      this.fxParticles.some((fx) => fx.kind !== 'z');
    if (hasActiveAction) return 'action';

    if (this.brain.sleepAmount > 0.95) return 'sleep';

    const hasAmbientMotion =
      now - this.lastAmbientAt < AMBIENT_RENDER_AFTER_MS ||
      this.brain.idleAct !== null ||
      this.brain.yawnAmount > 0.02 ||
      this.brain.stretchAmount > 0.02 ||
      this.brain.groomAmount > 0.02 ||
      this.brain.kneadAmount > 0.02 ||
      Math.abs(this.brain.dozeNod) > 0.02 ||
      (this.brain.peekHover > 0.01 && this.brain.peekHover < 0.99) ||
      Math.abs(this.brain.peekHoverSpring.v) > 0.02 ||
      (this.catBreed === 'dafeiyu' && this.brain.peekAmount > 0.01 && this.brain.peekAmount < 0.99) ||
      this.isBlinking ||
      Math.abs(this.eyeXSpring.v) > 0.02 ||
      Math.abs(this.eyeYSpring.v) > 0.02 ||
      Math.abs(this.faceTurnSpring.v) > 0.05;
    if (hasAmbientMotion) return 'ambient';

    return 'idle';
  }

  private getTargetIntervalMs(tier: RenderPacingTier, eco30: boolean): number {
    switch (tier) {
      case 'action':
        return eco30 ? 33.33 : 16.67;
      case 'ambient':
        return AMBIENT_FRAME_MS;
      case 'idle':
        return IDLE_FRAME_MS;
      case 'sleep':
        return DEEP_SLEEP_FRAME_MS;
    }
  }

  private scheduleNextFrame(tier: RenderPacingTier, sleepMs: number): void {
    this.rafId = null;
    this.pacingTier = tier;
    if (this.idleFrameTimer !== null) {
      this.timers.clearTimeout(this.idleFrameTimer);
    }
    this.idleFrameTimer = this.timers.setTimeout(() => {
      this.idleFrameTimer = null;
      this.rafId = this.timers.requestFrame(this.renderFrame);
    }, sleepMs);
  }

  private readonly renderFrame = (now: number): void => {
    const frameId = this.rafId;
    const workStart = this.clock.now();

    // Continuously adapt to VRR / ProMotion (24-120Hz) and display switches:
    // if direct rAF ever observes >=2 short intervals (<13.5ms), lock vsyncMs down immediately
    // so 120-240Hz displays never run uncapped even if startup happened at 60Hz (#59).
    if (this.directRafPrevMs > 0) {
      const gap = now - this.directRafPrevMs;
      if (gap >= 3.2 && gap <= 25) {
        if (gap < 13.5) {
          this.highRefreshHits = Math.min(4, this.highRefreshHits + 1);
          if (this.highRefreshHits >= 2) {
            this.vsyncMs = Math.min(this.vsyncMs, gap);
          }
        } else {
          this.highRefreshHits = Math.max(0, this.highRefreshHits - 1);
          if (this.highRefreshHits === 0) {
            this.vsyncMs = this.vsyncSamples === 0 ? gap : this.vsyncMs * 0.75 + gap * 0.25;
          }
        }
        if (this.vsyncSamples < 8) {
          this.vsyncSamples += 1;
        }
      }
    }

    const eco30 = this.gameActive || this.fpsCap === 30;
    const preTier = this.computePacingTier(now);
    const minIntervalMs =
      preTier === 'action'
        ? eco30
          ? Math.max(20, 33.33 - this.vsyncMs * 0.45)
          : this.vsyncMs < 13.5
            ? Math.max(10, 16.67 - this.vsyncMs * 0.45)
            : 0
        : preTier === 'ambient'
          ? 36
          : preTier === 'idle'
            ? 56
            : 85;

    if (this.lastRenderMs > 0 && minIntervalMs > 0) {
      const sinceLast = now - this.lastRenderMs;
      if (sinceLast >= 0 && sinceLast < minIntervalMs) {
        if (preTier === 'action' && !this.gameActive) {
          // Stay VSync-locked on rAF during active typing/animation (eliminates Windows 15.6ms setTimeout 33/50ms stutter!)
          this.pacingTier = 'action';
          this.directRafPrevMs = now;
          this.rafId = this.timers.requestFrame(this.renderFrame);
        } else {
          const preTargetMs =
            preTier === 'action' && this.gameActive ? 42 : this.getTargetIntervalMs(preTier, eco30);
          const remainingMs = preTargetMs - sinceLast;
          this.directRafPrevMs = 0;
          this.scheduleNextFrame(
            preTier,
            Math.max(4, Math.round(remainingMs - this.vsyncMs * 0.35)),
          );
        }
        return;
      }
    }

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.lastRenderMs = now;
    this.lastRenderPerfMs = workStart;
    this.update(dt, now);
    this.render();
    this.onAfterRender?.();

    if (this.rafId !== frameId) return;

    if (this.brain.sleepAmount > 0.96) {
      if (!this.sleepTrimSent) {
        this.sleepTrimSent = true;
        this.onDeepSleep?.();
      }
    } else if (this.brain.sleepAmount < 0.2) {
      this.sleepTrimSent = false;
    }

    // 4-tier adaptive frame pacing:
    // - Full action (typing, clicking, scrolling, petting, scruff/boop/chin/tail/peek slides, agent/mood bursts): 60 FPS (30 FPS eco)
    //   * 60Hz normal: native direct rAF (0 timer jitter)
    //   * 120-240Hz / ProMotion VRR normal: 60 FPS paced cap
    // - Ambient cursor-gaze / mouse follow / idle vignettes / peek hover pop-out: ~23 FPS (44ms, matches 33-45ms IPC cadence)
    // - Idle awake (including calmly settled edge-peek): ~15 FPS (66ms); Deep sleep: ~10 FPS (100ms)
    const tier = this.computePacingTier(now);
    if (tier === 'action' && !this.gameActive) {
      // Pure VSync-locked rAF pacing while active: 30 FPS eco and high-Hz 60 FPS cap skip frames
      // cleanly at top of renderFrame without Windows unfocused setTimeout 15.6ms quantization jitter.
      this.pacingTier = 'action';
      this.directRafPrevMs = now;
      this.rafId = this.timers.requestFrame(this.renderFrame);
      return;
    }

    this.directRafPrevMs = 0;
    const workMs = this.clock.now() - workStart;
    const targetMs =
      tier === 'action' && this.gameActive
        ? 42
        : this.getTargetIntervalMs(tier, eco30);
    const sleepMs = Math.max(
      tier === 'action' && this.gameActive ? 8 : 4,
      Math.round(targetMs - workMs - this.vsyncMs * 0.35),
    );

    // Pause after drawing so even a slow frame leaves CPU headroom on older hardware (Fixes #9)
    // and releases VSync rAF between frames during heavy GPU / CAD / game foreground apps (#152).
    this.scheduleNextFrame(tier, sleepMs);
  };

  wakeAction(now = this.clock.now()): void {
    this.lastActionAt = Math.max(this.lastActionAt, now);
    this.lastAmbientAt = Math.max(this.lastAmbientAt, now);
    // Interrupt slower ambient/idle/sleep timers immediately on real action,
    // without defeating active 60/30 FPS action pacing timers.
    if (this.idleFrameTimer === null || this.pacingTier === 'action') return;
    this.timers.clearTimeout(this.idleFrameTimer);
    this.idleFrameTimer = null;
    this.pacingTier = 'action';
    this.rafId = this.timers.requestFrame(this.renderFrame);
  }

  wakeAmbient(now = this.clock.now()): void {
    this.lastAmbientAt = Math.max(this.lastAmbientAt, now);
    // Never defeat active action or ambient pacing timers on high-Hz cursor storms;
    // only promote out of slow idle/sleep timers once an ambient frame interval has elapsed.
    if (
      this.idleFrameTimer === null ||
      this.pacingTier === 'action' ||
      this.pacingTier === 'ambient'
    ) {
      return;
    }
    if (now - this.lastRenderPerfMs < AMBIENT_FRAME_MS - 6) return;
    this.timers.clearTimeout(this.idleFrameTimer);
    this.idleFrameTimer = null;
    this.pacingTier = 'ambient';
    this.rafId = this.timers.requestFrame(this.renderFrame);
  }

  /** AI Companion trigger: playful single tail pat on Enter/Space. */
  public triggerTailPatDemo(): void {
    const vk = 0x0d;
    this.onKeyDown(vk, false);
    this.timers.setTimeout(() => this.onKeyUp(vk), 170);
  }

  spinePoint(t: number, breath: number): Vec2 {
    // t in [0..1]: 0 = ear tips, 1 = seated base on desk
    const u = Math.max(0, Math.min(1, 1 - t)); // 0 at hips, 1 at head
    const shearCurve = u * u * (3 - 2 * u); // smoothstep from hips up to head!
    // Measured mouse-lean shift (-46px at head) + lively typing left-right body/head sway (+-25px)!
    const leanAmp = this.scene2d.keyboardLayout === '108' ? 76 : this.scene2d.keyboardLayout === '98' ? 62 : 46;
    const scruffSwingX = this.brain.scruffAmount * this.brain.scruffSwing * 30 * Math.pow(Math.max(0, t - 0.14), 1.3);
    const peekCalm = 1 - Math.max(0, Math.min(1, this.brain.peekAmount));
    const leanX =
      (this.spineLean * leanAmp + this.typingSway * 25 + this.strikeRock * 10) * shearCurve * peekCalm +
      scruffSwingX;
    const swayDipY = Math.abs(this.typingSway) * 4.0 * shearCurve;
    const sleepSinkY = this.brain.sleepAmount * 16.5 * shearCurve;
    const squashDipY = this.squashSpring.x * 6.5 * shearCurve;
    const dozeDropY = this.brain.dozeNod * 15.5 * shearCurve;
    const yawnLiftY = -(this.brain.yawnAmount * 6.5 + this.brain.tailYowlAmount * 3.8) * shearCurve;
    const chinLiftY = -this.brain.chinAmount * 7.5 * shearCurve;
    // Stretch: head lifts slightly while lower chest bows gently forward; Scruff: lifts gently inside top headroom & stretches lower body!
    const stretchCurveY =
      this.brain.stretchAmount * (-9.5 * shearCurve + 8.5 * Math.sin(t * Math.PI));
    const scruffLiftY = Math.min(1, this.brain.scruffAmount) * (-14 + (t - 0.18) * 16);
    const hunchY =
      (this.typingHunch * 13 + this.bodyBob * 3.2 + breath) * shearCurve +
      swayDipY +
      sleepSinkY +
      squashDipY +
      dozeDropY +
      yawnLiftY +
      chinLiftY +
      stretchCurveY +
      scruffLiftY;
    // Slight forward drop when leaning deeply to the mouse
    const leanDropY = Math.abs(this.spineLean) * 6 * shearCurve;
    return {
      x: this.scene2d.catCenterX + leanX,
      y: this.scene2d.catTopY + t * this.scene2d.catHeight + hunchY + leanDropY,
    };
  }

  private getLiveShoulder(paw: PawState, breath: number): Vec2 {
    const sp = this.spinePoint(paw.shoulderNormY, breath);
    return {
      x: sp.x + paw.shoulderHalfX,
      y: sp.y,
    };
  }

  private getLiveCurledPawPos(paw: PawState, breath: number): Vec2 {
    // Bent forearm elbow -> cute curled paw sitting near lower belly (matches 8.3s / 10.6s!)
    const sp = this.spinePoint(0.84, breath);
    const bob = Math.sin(this.elapsed * 12 + (paw.side === 'left' ? 0 : Math.PI)) * (1.5 + this.brain.typingEnergy * 2.0);
    const xOff = paw.side === 'left' ? -24 : 24;
    return {
      x: sp.x + xOff,
      y: sp.y + bob,
    };
  }

  // ---- Input event handlers ----

  public onKeyDown(vk: number, repeat: boolean, fromDirectClick = false): void {
    if (this.brain.privacyMode) {
      if (!repeat) this.brain.onPrivacyTyping();
      return;
    }
    const now = this.clock.now();
    const spec = resolveKeyByVk(vk, this.scene2d.keyboardLayout);
    if (!spec) return;
    if (fromDirectClick && !repeat) {
      // User clicked a key directly on KuroCat's desktop keyboard: free the left paw from the mouse
      // so both paws and tail animate naturally just like real typing.
      this.brain.lastMouseMoveAt = -10000;
      this.brain.mouseLeftDown = false;
    }
    this.brain.wakeCat(now, repeat ? 'gentle' : 'abrupt');

    const anim = this.scene2d.keyAnims.get(spec.id);
    if (anim) {
      anim.pressed = true;
      anim.pressAmount = 1;
      anim.lastHitAt = now;
    }

    if (repeat) {
      this.brain.lastAnyKeyAt = now;
      const held = this.brain.heldKeys.get(vk);
      if (held) held.at = now;
      if (this.catTail.heldVks.has(vk)) {
        this.brain.catTailHeldAt.set(vk, now);
      }
      return;
    }

    const prevAnyKeyAt = this.brain.lastAnyKeyAt;
    this.brain.lastAnyKeyAt = now;
    this.brain.recentKeyTimes.push(now);
    if (this.brain.recentKeyTimes.length > 26) this.brain.recentKeyTimes.shift();

    // Key mashing (4+ keys within 180ms) irritates the cat slightly!
    let burstCount = 0;
    for (let i = this.brain.recentKeyTimes.length - 1; i >= 0; i--) {
      if (now - this.brain.recentKeyTimes[i] <= 180) burstCount++;
      else break;
    }
    if (burstCount >= 4) {
      this.brain.pokeAnnoy(0.32, now);
    }

    this.bodyBob = Math.min(1.15, this.bodyBob + 0.65);
    this.scene2d.kbBounce = Math.min(1, this.scene2d.kbBounce + 0.45);
    this.squashSpring.kick(1.85);

    const activelyMousing =
      this.brain.mouseLeftDown ||
      this.brain.mouseRightDown ||
      now - this.brain.lastMouseMoveAt < MOUSE_BUSY_MS.cat ||
      // 拍板 19 (P1/B5b): a finger on the trackpad counts as a busy mouse hand (as in 3D). Sprite avatar unchanged (B6).
      (this.catBreed !== 'dafeiyu' && this.scene2d.pad.enabled && this.scene2d.pad.points.length > 0);
    const rawKeyPt = this.scene2d.getKeyWorldCenter(spec);
    this.nameTag2d.onTypingImpulse(rawKeyPt.x < this.scene2d.kbCenterX ? -1 : 1);
    const useTail = this.shouldUseTailForKey(spec, rawKeyPt, activelyMousing, prevAnyKeyAt, now);

    if (this.catBreed === 'dafeiyu') {
      const dafeiyuLayout = this.buildDaFeiYuLayout();
      const dafeiyuMouseBusy =
        dafeiyuLayout.mouseLeft ||
        dafeiyuLayout.mouseRight ||
        now - dafeiyuLayout.mouseActiveAt < MOUSE_BUSY_MS.sprite;
      const dafeiyuUseTail =
        useTail ||
        this.shouldUseTailForKey(spec, rawKeyPt, dafeiyuMouseBusy, prevAnyKeyAt, now);
      const pt = dafeiyuUseTail ? this.scene2d.getTailTargetPoint(spec) : rawKeyPt;
      this.dafeiyu.onKeyDown(vk, pt, dafeiyuLayout, repeat, dafeiyuUseTail);
      if (this.showKeyBubbles) {
        const label = formatBubbleForVk(vk, spec);
        if (label) {
          this.scene2d.spawnBubble(label, spec.id === 'space', pt.x, now);
        }
      }
      return;
    }

    if (this.rng.next() < 0.16) {
      if (this.rng.next() < 0.5) this.earTwitchLeft = 1;
      else this.earTwitchRight = 1;
    }

    const layout = getKeyboardLayout(this.scene2d.keyboardLayout);
    const isCatFacing = this.scene2d.keyboardOrientation === 'cat';
    const keyColCenter = spec.uStart + spec.uWidth * 0.5;
    const screenKeyCol = isCatFacing ? layout.totalUnits - keyColCenter : keyColCenter;
    const midCol = layout.totalUnits * 0.5;
    const keyBias = Math.max(-1, Math.min(1, (screenKeyCol - midCol) / (layout.totalUnits * 0.34)));
    this.lastKeyBias = keyBias;
    this.typingGroovePhase += 1.22;

    let targetPoint = rawKeyPt;
    let chosen: PawState;

    if (useTail) {
      const clampedTailPt = this.scene2d.getTailTargetPoint(spec);
      if (!this.catTail.active && this.catTail.reach < 0.08) {
        const hipRight = this.spinePoint(0.84, 0);
        this.catTail.tipX = hipRight.x + 126;
        this.catTail.tipY = hipRight.y - 37;
      }
      // Continuous typing keeps the tip planted on the keycaps: only a key that arrives after a real pause
      // gets the lift-and-slap windup, otherwise the tip would buzz at the keystroke rate.
      const sinceLastPat = this.brain.tailClaimKey(vk, now);
      this.catTail.targetX = clampedTailPt.x;
      this.catTail.targetY = clampedTailPt.y;
      if (sinceLastPat >= TAIL_PAT_WINDUP_GAP_MS) this.catTail.tapAt = now;
      this.catTail.impactSquash = 1.0;

      // Subtle playful hip shift & rock as the tail pats the chosen key!
      const tailSideSign = clampedTailPt.x >= this.scene2d.catCenterX ? 1 : -1;
      this.strikeRockVel += tailSideSign * (0.95 + this.brain.typingEnergy * 0.65);
      this.squashSpring.kick(0.95);
      this.headTiltSpring.kick(tailSideSign * 0.32);
      if (!activelyMousing) {
        this.typingSwayVel +=
          (keyBias * 1.15 + Math.cos(this.typingGroovePhase) * 0.75) *
          (0.85 + this.brain.typingEnergy * 0.35);
      }

      if (this.showKeyBubbles) {
        const label = formatBubbleForVk(vk, spec);
        if (label) {
          this.scene2d.spawnBubble(label, spec.id === 'space', clampedTailPt.x, now);
        }
      }
      return;
    }

    const splitCol = keySplitCol(this.scene2d.keyboardLayout, isCatFacing);
    const assigned = assignKeyLimb({
      isSpace: spec.id === 'space',
      activelyMousing,
      screenKeyCol,
      splitCol,
      lastSpacePaw: this.brain.lastSpacePaw,
    });
    this.brain.lastSpacePaw = assigned.lastSpacePaw;
    chosen = assigned.side === 'left' ? this.leftPaw : this.rightPaw;
    if (spec.id === 'space') {
      const spaceU = isCatFacing
        ? chosen.side === 'left'
          ? spec.uStart + spec.uWidth * 0.68
          : spec.uStart + spec.uWidth * 0.32
        : chosen.side === 'left'
          ? spec.uStart + spec.uWidth * 0.32
          : spec.uStart + spec.uWidth * 0.68;
      const rY = spec.rowY ?? spec.row;
      targetPoint = this.scene2d.projectKeyboardPoint(spaceU, rY + 0.50);
    }

    const sideSign = chosen.side === 'left' ? -1 : 1;
    this.strikeRockVel += sideSign * (1.75 + this.brain.typingEnergy * 1.25);
    this.headTiltSpring.kick(sideSign * 0.42);
    if (!activelyMousing) {
      // Lively groove impulse: rocks head & upper body back and forth as the cat types!
      this.typingSwayVel += (keyBias * 2.1 + Math.cos(this.typingGroovePhase) * 1.65) * (0.9 + this.brain.typingEnergy * 0.45);
    }

    const other = chosen.side === 'left' ? this.rightPaw : this.leftPaw;
    const strike = strikeCommand(chosen, other, activelyMousing);
    const prevShoulder = this.getLiveShoulder(chosen, 0);
    if (strike.fromPoke && Math.hypot(targetPoint.x - chosen.pos.x, targetPoint.y - chosen.pos.y) > 22) {
      chosen.smears.push({
        sx: prevShoulder.x,
        sy: prevShoulder.y,
        px: chosen.pos.x,
        py: chosen.pos.y,
        alpha: 0.28,
      });
      if (chosen.smears.length > 3) chosen.smears.shift();
    }

    if (strike.fromRest) {
      const startPt = this.getLiveCurledPawPos(chosen, 0);
      chosen.pos = { x: startPt.x, y: startPt.y };
      chosen.vel = { x: 0, y: 0 };
    }
    const clampedTarget = this.scene2d.clampToKeyboardSurface(targetPoint);
    chosen.mode = strike.mode;
    chosen.target = clampedTarget;
    chosen.pokeTime = 0;
    chosen.impactSquash = 0.85;
    chosen.lastActiveAt = now;
    this.brain.heldKeys.set(vk, {
      side: chosen.side,
      specId: spec.id,
      x: clampedTarget.x,
      y: clampedTarget.y,
      at: now,
    });

    if (strike.otherMode) {
      other.mode = strike.otherMode;
      other.lastActiveAt = now;
    }

    if (this.showKeyBubbles) {
      const label = formatBubbleForVk(vk, spec);
      if (label) {
        this.scene2d.spawnBubble(label, spec.id === 'space', targetPoint.x, now);
      }
    }
  }

  public onKeyUp(vk: number): void {
    this.dafeiyu.onKeyUp(vk);
    this.brain.heldKeys.delete(vk);
    this.brain.tailReleaseKey(vk);
    if (this.brain.privacyMode) return;
    const spec = resolveKeyByVk(vk, this.scene2d.keyboardLayout);
    if (!spec) return;
    this.wakeAction();
    let stillHeldSameSpec = false;
    for (const h of this.brain.heldKeys.values()) {
      if (h.specId === spec.id) {
        stillHeldSameSpec = true;
        break;
      }
    }
    if (!stillHeldSameSpec) {
      const anim = this.scene2d.keyAnims.get(spec.id);
      if (anim) anim.pressed = false;
    }
  }

  public onGlobalMouseMove(nx: number, ny: number): void {
    const now = this.clock.now();
    const moveDelta = Math.hypot(nx - this.brain.lastMouseNX, ny - this.brain.lastMouseNY);

    // Always capture full-screen cursor position for screen-center eye tracking even when desktop mouse is hidden
    if (!this.embedded) {
      this.brain.hasGlobalScreenCursor = true;
    }

    // Ignore 0px synthetic repeats & tiny optical-sensor micro-jitter (~3-4px; ~7-8px when napping)
    // so the sleep countdown is never silently reset and a desk bump never wakes a sleeping cat!
    const jitterThreshold = this.brain.asleep || this.brain.sleepAmount > 0.35 ? 0.006 : 0.0028;
    if (moveDelta < jitterThreshold) {
      return;
    }

    this.brain.lastMouseNX = nx;
    this.brain.lastMouseNY = ny;
    this.brain.lastCursorEyeAt = now;

    if (!this.scene2d.mouseVisible && !this.scene2d.tabletActive) {
      if (!(this.brain.asleep && this.brain.sleepAmount > 0.92)) {
        this.wakeAmbient(now);
      }
      return;
    }

    // Ignore micro-jitter while actively typing so a tiny desk bump never hijacks the typing paw
    const typingNow = now - this.brain.lastAnyKeyAt < 500 || this.brain.heldKeys.size > 0;
    if (typingNow && moveDelta < 0.015) {
      return;
    }

    // Casual mouse travel uses ambient (~23 FPS) pacing unless it wakes a sleeping cat
    // or triggers laser-pointer Curious mode in update().
    this.brain.wakeCat(now, 'abrupt', false);
    // On desktop, onGlobalMouseMove carries true full-screen 0..1 coords; on embedded web, window pointermove feeds onPointerSpeedSample directly
    if (!this.embedded) {
      this.brain.recordPointerSpeed(nx, ny, now);
    }
    if (this.scene2d.pad.enabled && !this.scene2d.tabletActive) {
      this.scene2d.pad.onPointerMove(nx, ny, now);
    }
    this.scene2d.mouseTargetOffsetX = (nx - 0.5) * (this.catBreed === 'dafeiyu' ? 14 : 20);
    this.scene2d.mouseTargetOffsetY = (ny - 0.5) * (this.catBreed === 'dafeiyu' ? 11 : 18);
    this.scene2d.tabletTargetPenX = (Math.max(0, Math.min(1, nx)) - 0.5) * 2;
    this.scene2d.tabletTargetPenY = (Math.max(0, Math.min(1, ny)) - 0.5) * 2;
    this.brain.lastMouseMoveAt = now;

    this.applyPointerClaim(now);
  }

  public onMouseDown(button: string, point?: PadPoint): void {
    if (!this.scene2d.mouseVisible && !this.scene2d.tabletActive) return;
    if (this.scene2d.pad.enabled && !this.scene2d.tabletActive) this.scene2d.pad.press(point);
    const now = this.clock.now();
    this.brain.wakeCat(now, 'abrupt');
    this.squashSpring.kick(1.2);
    if (button === 'left') {
      this.brain.mouseLeftDown = true;
      this.brain.mouseDownAt.left = now;
      this.scene2d.mouseLeftPress = 1;
      this.scene2d.spawnMouseBadge('left', now);
    } else if (button === 'right') {
      this.brain.mouseRightDown = true;
      this.brain.mouseDownAt.right = now;
      this.scene2d.mouseRightPress = 1;
      this.scene2d.spawnMouseBadge('right', now);
    } else if (button === 'middle') {
      this.brain.mouseMiddleDown = true;
      this.brain.mouseDownAt.middle = now;
      this.scene2d.mouseMiddlePress = 1;
      this.scene2d.spawnMouseBadge('middle', now);
    }

    this.brain.lastMouseMoveAt = now;
    this.brain.lastMouseClickAt = now;
    this.dafeiyu.resetLeftHandForMouse();
    this.dafeiyu.onMouseAction(now);
    const clickPaw = this.applyPointerClaim(now);
    clickPaw.impactSquash = 0.72;
  }

  public onMouseUp(button: string): void {
    if (!this.scene2d.mouseVisible && !this.scene2d.tabletActive) return;
    this.wakeAction();
    if (button === 'left') {
      this.brain.mouseLeftDown = false;
      this.brain.mouseDownAt.left = 0;
    } else if (button === 'right') {
      this.brain.mouseRightDown = false;
      this.brain.mouseDownAt.right = 0;
    } else if (button === 'middle') {
      this.brain.mouseMiddleDown = false;
      this.brain.mouseDownAt.middle = 0;
    }
  }

  public onMouseWheel(delta = 0): void {
    if (!this.scene2d.mouseVisible && !this.scene2d.tabletActive) return;
    const now = this.clock.now();
    if (this.scene2d.pad.enabled && !this.scene2d.tabletActive && delta !== 0) {
      this.scene2d.pad.onScroll(delta, now);
    }
    this.brain.wakeCat(now, 'abrupt');
    this.scene2d.mouseScrollFlash = 1;
    this.brain.lastMouseMoveAt = now;
    this.brain.lastMouseClickAt = now;
    this.dafeiyu.resetLeftHandForMouse();
    this.dafeiyu.onMouseAction(now);
    this.applyPointerClaim(now);
  }

  isCursorNearDafeiyuPeekHead(relX: number, relY: number): boolean {
    if (this.catBreed !== 'dafeiyu' || this.brain.peekAmount <= 0.35) return false;
    const { tx, ty, rot, pivotX, pivotY } = this.peekTransform;
    if (this.embedded) {
      // Embedded callers pass inverse-peekTransform logical coords via clientToLogical()
      const lx = relX * this.scene2d.logicalW;
      const ly = relY * this.scene2d.logicalH;
      if (this.hitTestCatZoneLogical(lx, ly) !== 'head') return false;
      const { offsetX, offsetY, uniformScale } = this.getViewportTransform();
      const s = Math.max(0.001, uniformScale);
      const leftEdge = -offsetX / s;
      const rightEdge = (this.canvas.width - offsetX) / s;
      const topEdge = -offsetY / s;
      const bottomEdge = (this.canvas.height - offsetY) / s;
      const dx = lx - pivotX;
      const dy = ly - pivotY;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      const vx = pivotX + tx + dx * cos - dy * sin;
      const vy = pivotY + ty + dx * sin + dy * cos;
      return vx >= leftEdge && vx <= rightEdge && vy >= topEdge && vy <= bottomEdge;
    }
    if (relX < 0 || relX > 1 || relY < 0 || relY > 1) return false;
    const rawX = relX * this.scene2d.logicalW;
    const rawY = relY * this.scene2d.logicalH;
    const dx = rawX - (pivotX + tx);
    const dy = rawY - (pivotY + ty);
    const cos = Math.cos(-rot);
    const sin = Math.sin(-rot);
    const lx = pivotX + dx * cos - dy * sin;
    const ly = pivotY + dx * sin + dy * cos;
    return this.hitTestCatZoneLogical(lx, ly) === 'head';
  }

  private update(dt: number, now: number): void {
    this.elapsed += dt;

    this.brain.stepInputSafety(now);

    this.scene2d.updateMouseAnim(dt, now);

    const frame = this.brain.step(dt, now);
    const { isCatMode, isTypingRecently, scruffWanted, peekWanted, curiousNow } = frame.gates;
    const { peekClamped, scruffClamped, curiousClamped } = frame.gates;
    const { act, actU, actEnv, groomHeadBob, groomHeadTilt, dozeTilt } = frame.vignette;
    const smoothstep = (a: number, b: number, x: number) => {
      const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };

    // 2) Staggered 240Hz spring posture (body & hunch follow a beat behind head & eyes!)
    const peekCalm = 1 - peekClamped;
    const targetHunch = scruffClamped > 0.1 || peekWanted
      ? 0
      : isTypingRecently
        ? 0.45 + this.brain.typingEnergy * 0.55
        : curiousClamped * 0.28 + groomHeadBob * 0.52 + this.brain.kneadAmount * 0.24;
    this.typingHunch = Math.max(0, Math.min(1.2, this.hunchSpring.step(targetHunch * peekCalm, dt)));
    this.squashSpring.step(
      (this.brain.sleepAmount * 0.35 -
        curiousClamped * 0.25 -
        this.brain.yawnAmount * 0.30 -
        this.brain.stretchAmount * 0.38 -
        scruffClamped * 0.28) *
        peekCalm,
      dt,
    );

    const rockAcc = -this.strikeRock * 140 - this.strikeRockVel * 14;
    this.strikeRockVel += rockAcc * dt;
    this.strikeRock = Math.max(-1, Math.min(1, this.strikeRock + this.strikeRockVel * dt));

    this.bodyBob = Math.max(0, this.bodyBob - dt * 11.5);
    this.scene2d.kbBounce = Math.max(0, this.scene2d.kbBounce - dt * 15);

    // Playful left-right body & head groove sway during pure typing (damped cleanly while peeking so head stays centered between paws!)
    const pureTypingActive = !peekWanted && isTypingRecently && this.leftPaw.mode !== 'mouse';
    if (pureTypingActive) {
      this.typingGroovePhase += dt * (4.8 + this.brain.typingEnergy * 5.2);
    }
    const grooveWave = Math.sin(this.typingGroovePhase) * (0.58 + this.brain.typingEnergy * 0.44);
    const kneadSway = this.brain.kneadAmount > 0.05 ? Math.sin(this.brain.kneadPhase) * 0.22 * this.brain.kneadAmount : 0;
    const targetTypingSway = peekWanted
      ? 0
      : pureTypingActive
        ? Math.max(-1.1, Math.min(1.1, grooveWave * 0.72 + this.lastKeyBias * 0.55))
        : this.leftPaw.mode === 'mouse' && isTypingRecently
          ? Math.sin(this.typingGroovePhase) * 0.16
          : kneadSway;
    const swayAcc = (targetTypingSway * peekCalm - this.typingSway) * 118 - this.typingSwayVel * 12.5;
    this.typingSwayVel += swayAcc * dt;
    this.typingSway = Math.max(-1.2, Math.min(1.2, this.typingSway + this.typingSwayVel * dt));

    // Measured spine-shear lean via 240Hz spring (1.9 Hz -> organic weighty follow-through!)
    let targetLean = 0;
    if (!peekWanted && this.leftPaw.mode === 'mouse') {
      const mouseSweepBias = (this.scene2d.mouseOffsetX / 18) * 0.22;
      targetLean = this.rightPaw.mode === 'poke'
        ? -0.52 + mouseSweepBias
        : -0.96 + mouseSweepBias;
    } else if (!peekWanted && this.catTail.reach > 0.05) {
      const tailDir = Math.max(-1, Math.min(1, (this.catTail.tipX - this.scene2d.catCenterX) / (this.scene2d.kbWidth * 0.5)));
      targetLean = tailDir * 0.14 * this.catTail.reach;
    }
    this.spineLean = this.spineLeanSpring.step(targetLean * peekCalm, dt);

    // Screen-center gaze basis on desktop (prevents cats parked in a screen corner from
    // permanently rolling their eyes toward the opposite corner!), smoothly blending into local
    // window eye contact whenever the cursor approaches or hovers over the pet itself.
    const { gx, gy } = this.brain.gazeBasis();

    const wakeElapsed = (now - this.brain.wakeAt) / 1000;
    const wakeShake =
      wakeElapsed >= 0 && wakeElapsed < 0.55
        ? Math.sin(wakeElapsed * 36) * 0.18 * (1 - wakeElapsed / 0.55)
        : 0;
    const fidgetTilt = act && act.kind === 'tilt' ? act.side * 0.19 * actEnv : 0;
    // Continuous smooth head cock when curious (never snaps left/right across dx=0!)
    const curiousCock = curiousClamped * 0.16 * gx;
    const sleepTilt = this.brain.sleepAmount * 0.08;
    const chinSway = this.brain.chinAmount > 0.05 ? Math.sin(this.elapsed * 3.4) * 0.10 * this.brain.chinAmount : 0;
    const scruffTilt = -scruffClamped * this.brain.scruffSwing * 0.16;
    const dizzyPost = this.brain.dizzyAmount * (1 - scruffClamped * 0.55);
    const dizzySway = dizzyPost > 0.01 ? Math.sin(this.brain.dizzyWobblePhase) * 0.21 * dizzyPost : 0;
    const dizzyRemMs = this.brain.dizzyUntil - now;
    const dizzyRecoveryShake =
      !scruffWanted && this.brain.dizzyAmount > 0.12 && dizzyRemMs > 0 && dizzyRemMs < 420
        ? Math.sin((1 - dizzyRemMs / 420) * Math.PI * 6) * 0.24 * (dizzyRemMs / 420)
        : 0;
    const treatTilt =
      this.brain.treatActive && this.brain.treatPhase === 'licking'
        ? Math.sin(this.brain.treatLickPhase * 0.5) * 0.10
        : this.brain.treatActive && this.brain.treatPhase === 'afterglow'
          ? Math.sin(this.brain.treatLickPhase * 0.45) * 0.12
          : this.brain.treatActive
            ? Math.tanh((this.brain.treatTipX - this.scene2d.catCenterX) / 110) * 0.14
            : 0;
    const desiredHeadTilt =
      this.typingSway * 0.18 +
      this.typingHunch * (this.strikeRock * 0.065 - 0.02) +
      this.spineLean * 0.085 +
      fidgetTilt +
      curiousCock +
      sleepTilt +
      dozeTilt +
      groomHeadTilt +
      chinSway +
      scruffTilt +
      dizzySway +
      treatTilt;
    this.headTilt = this.headTiltSpring.step(desiredHeadTilt, dt) + wakeShake + this.brain.boopShake + dizzyRecoveryShake;

    this.lastDt = dt;
    this.brain.stepComfort(dt);

    // Dynamic ear spring (5.2Hz, damping 0.36): perks up when curious/excited, flattens into airplane ears when cross, droops gently when scruffed, dizzy or yawning!
    const earTarget = isCatMode
      ? 0.12 * this.brain.typingEnergy * (1 - this.brain.crossAmount) +
        0.16 * curiousClamped +
        0.14 * peekClamped * (0.4 + 0.6 * this.brain.peekHover) +
        (this.brain.treatActive && (this.brain.treatPhase === 'tracking' || this.brain.treatPhase === 'approach') ? 0.16 : 0) -
        0.20 * this.brain.treatBlissAmt -
        0.34 * this.brain.treatImpatientAmt -
        0.18 * this.brain.squintAmount -
        0.58 * this.brain.crossAmount -
        0.22 * scruffClamped -
        0.28 * this.brain.dizzyAmount -
        0.26 * this.brain.yawnAmount -
        0.22 * this.brain.stretchAmount -
        0.12 * this.brain.sleepAmount
      : 0;
    this.earPerkSpring.step(earTarget, dt);

    if (this.catBreed === 'dafeiyu') {
      this.dafeiyu.update(dt, now, this.buildDaFeiYuLayout());
    } else {
      // Plan A Gamepad 3-limb coordination: route signature 2D cat tail onto 3rd+ simultaneous control!
      // P1/B4b: the Brain decides (gamepadTailGate / assignGamepadTail); the Avatar moves the tail.
      const gpTailGated = this.brain.gamepadTailGate(this.scene2d.gamepadActive);
      const gpLimbs = gpTailGated ? this.scene2d.computeGamepad2DLimbs() : null;
      const gpTail = this.brain.assignGamepadTail(gpTailGated, Boolean(gpLimbs?.tail), gpLimbs?.tailKey ?? '');
      if (gpTail.claim && gpLimbs?.tail) {
        if (!this.catTail.active && this.catTail.reach < 0.08) {
          const hipRight = this.spinePoint(0.84, 0);
          this.catTail.tipX = hipRight.x + 126;
          this.catTail.tipY = hipRight.y - 37;
        }
        this.brain.tailPat(now, now + 80);
        this.catTail.targetX = gpLimbs.tail.x;
        this.catTail.targetY = gpLimbs.tail.y;
        if (gpTail.switched) {
          this.catTail.tapAt = now;
          this.catTail.impactSquash = 1.0;
        }
      } else if (gpTail.release) {
        this.brain.tailReleaseIfFree(now);
      }

      // Update plush cat tail key-patting physics for keys near the tail (and Plan A gamepad 3rd-hand!)
      if (this.brain.privacyMode || this.brain.asleep) {
        this.brain.tailDrop();
      }
      const tailAge = Math.max(0, now - this.catTail.tapAt);
      const sinceLastPat = now - this.catTail.patAt;
      const tailPressing =
        this.catTail.active && (this.catTail.heldVks.size > 0 || this.brain.gpTailWasActive || sinceLastPat < 155);
      const sinceTailRelease =
        this.catTail.heldVks.size > 0 || this.brain.gpTailWasActive
          ? 0
          : Math.max(0, now - Math.max(this.catTail.patAt + (this.scene2d.gamepadActive ? 60 : 155), this.catTail.releaseAt));
      const releaseHoldMs = this.scene2d.gamepadActive ? 130 : 460;
      if (this.catTail.active && !tailPressing && sinceTailRelease > releaseHoldMs) {
        this.brain.tailRetract();
      }

      const targetReach = this.catTail.active ? 1 : 0;
      const reachRate = this.catTail.active ? 28 : 9.5;
      this.catTail.reach += (targetReach - this.catTail.reach) * (1 - Math.exp(-reachRate * dt));
      if (this.catTail.reach < 0.002 && !this.catTail.active) this.catTail.reach = 0;

      let targetHover = 0;
      if (this.catTail.active) {
        if (tailAge < 75) {
          targetHover = Math.sin((tailAge / 75) * Math.PI) * 24;
        } else if (tailPressing) {
          targetHover = 0;
        } else {
          targetHover = 13 + Math.sin(now * 0.012) * 2.2;
        }
      }
      const hoverRate = tailAge < 75 ? 45 : tailPressing ? 52 : 16;
      this.catTail.hover += (targetHover - this.catTail.hover) * (1 - Math.exp(-hoverRate * dt));

      const tipFollow = 1 - Math.exp(-34 * dt);
      this.catTail.tipX += (this.catTail.targetX - this.catTail.tipX) * tipFollow;
      this.catTail.tipY += (this.catTail.targetY - this.catTail.tipY) * tipFollow;
      this.catTail.impactSquash = Math.max(0, this.catTail.impactSquash - dt * 6.5);

      // Smooth the near/far bezier blend used by drawTail() so hand-alternating typing sweeps the tail
      // silhouette around the hip instead of flickering between two shapes on every keystroke.
      const tailStartX = this.spinePoint(0.84, 0).x + 56;
      const tipRel = tailStartX - 10 - this.catTail.tipX;
      const targetCrossLeft = Math.max(0, Math.min(1, tipRel / (this.scene2d.kbWidth * 0.65)));
      this.tailCrossLeft +=
        (targetCrossLeft - this.tailCrossLeft) * (1 - Math.exp(-TAIL_CROSS_BLEND_RATE * dt));

      // Rhythmic 3-beat grumpy tail desk-thump when cross (lift slowly -> slam hard -> bounce keyboard & dust puffs!)
      let targetThumpLift = 0;
      let targetThumpLash = 0;
      if (this.brain.crossAmount > 0.08 && this.catTail.reach < 0.25) {
        const prevPhase = this.thumpPhase;
        this.thumpPhase += dt * 2.55;
        const beat = Math.floor(this.thumpPhase);
        const u = this.thumpPhase - beat;
        const restingBeat = beat % 4 === 3;
        if (!restingBeat) {
          targetThumpLift =
            u < 0.58
              ? smoothstep(0, 0.58, u)
              : u < 0.72
                ? 1 - ((u - 0.58) / 0.14) ** 2
                : 0;
        }
        targetThumpLash = Math.sin(this.thumpPhase * Math.PI * 0.5);
        const slamAt = beat + 0.72;
        if (!restingBeat && this.brain.isCross && prevPhase < slamAt && this.thumpPhase >= slamAt) {
          this.onTailDeskSlam(now);
        }
      }
      this.thumpLift += (targetThumpLift - this.thumpLift) * (1 - Math.exp(-38 * dt));
      this.thumpLash += (targetThumpLash - this.thumpLash) * (1 - Math.exp(-18 * dt));
    }

    this.deskHopY = this.deskHopSpring.step(0, dt);
    this.headsetSpring.step(this.headphonesOn ? 1 : 0, dt);

    if (this.scene2d.tabletActive && isCatMode) {
      this.scene2d.updateTablet(dt, now);
    }

    if (this.scene2d.gamepadActive && isCatMode) {
      this.scene2d.updateGamepad(dt);
    }

    // Floating sleepy comic "Z" particles when asleep
    if (isCatMode && this.brain.sleepAmount > 0.68 && now >= this.nextZAt) {
      this.nextZAt = now + 1350;
      const headPt = this.spinePoint(0.18, 0);
      this.fxParticles.push({
        kind: 'z',
        x: headPt.x + 42,
        y: headPt.y - 18,
        vx: 9,
        vy: -24,
        size: 13,
        createdAt: now,
        lifetime: 2400,
      });
    }

    // Update FX particles (impact starburst, dust puffs, sleep Zzz)
    for (let i = this.fxParticles.length - 1; i >= 0; i--) {
      const fx = this.fxParticles[i];
      if (now - fx.createdAt >= fx.lifetime) {
        this.fxParticles.splice(i, 1);
        continue;
      }
      fx.x += fx.vx * dt;
      fx.y += fx.vy * dt;
      if (fx.kind === 'dust') {
        fx.vx *= Math.exp(-2.2 * dt);
        fx.vy *= Math.exp(-1.5 * dt);
      }
    }

    // Note: active emotional/physics transitions (curious, cross, scruff, boop, chin, tail poke,
    // edge-peek slide, sleep transition, wake shake, desk hop, non-Z FX) and ambient gaze/fidgets
    // are evaluated directly by computePacingTier() so they never tack an extra 2.2s of 60 FPS
    // tail-off onto finished transitions, settled edge-peek, or sleep entry.

    this.earTwitchLeft = Math.max(0, this.earTwitchLeft - dt * 8);
    this.earTwitchRight = Math.max(0, this.earTwitchRight - dt * 8);

    // Pause blinking while staring curiously at fast cursor!
    if (curiousNow && this.elapsed >= this.nextBlinkAt - 0.2) {
      this.nextBlinkAt = this.elapsed + 0.6;
    }
    if (!this.isBlinking && this.elapsed >= this.nextBlinkAt) {
      this.isBlinking = true;
      this.blinkProgress = 0;
    }
    if (this.isBlinking) {
      this.blinkProgress += dt * 12;
      if (this.blinkProgress >= 2) {
        this.isBlinking = false;
        this.blinkProgress = 0;
        this.nextBlinkAt = this.elapsed + 2.8 + this.rng.next() * 3.6;
      }
    }

    // 3) Silky normalized eye tracking (9.5Hz critically-damped -> liquid follow!) & 2.5D face turn (2.9Hz -> follows a beat behind!)
    const cursorRecentlyMoved =
      now - this.brain.lastCursorEyeAt < 2400 || now - this.brain.lastMouseMoveAt < 2400;
    const pureTypingGlance = cursorRecentlyMoved || curiousNow ? 0 : this.typingHunch;
    let targetGazeX =
      gx * (1 - pureTypingGlance * 0.45) +
      pureTypingGlance * Math.max(-1, Math.min(1, this.typingSway * 0.55 + this.lastKeyBias * 0.32));
    let targetGazeY =
      gy * (1 - pureTypingGlance * 0.45) + pureTypingGlance * 0.72;

    if (act && act.kind === 'look') {
      targetGazeX = targetGazeX * (1 - actEnv) + act.side * 0.85 * actEnv;
      targetGazeY = targetGazeY * (1 - actEnv) - 0.22 * actEnv;
    }
    if (act && act.kind === 'doze' && actU >= 0.54) {
      const post = (actU - 0.54) / 0.46;
      const glance = Math.sin(Math.min(1, post / 0.65) * Math.PI * 2) * 0.72;
      targetGazeX = glance;
      targetGazeY = -0.14;
    }
    if (this.brain.tailGlanceAmount > 0.05) {
      targetGazeX = targetGazeX * (1 - this.brain.tailGlanceAmount * 0.85) + 0.92 * this.brain.tailGlanceAmount * 0.85;
      targetGazeY = targetGazeY * (1 - this.brain.tailGlanceAmount * 0.6) + 0.35 * this.brain.tailGlanceAmount * 0.6;
    }
    if (this.brain.crossAmount > 0.05) {
      // Stable huffy side-glance (locked direction -> zero sudden left/right snap when cursor crosses center!)
      const huffX = this.brain.crossHuffDir * 0.72 * this.brain.crossAmount;
      targetGazeX = targetGazeX * (1 - this.brain.crossAmount * 0.62) + huffX * 0.62;
    }
    if (this.brain.treatActive && this.brain.treatPhase !== 'idle') {
      const mouth = this.getTreatMouth2D();
      targetGazeX = Math.tanh((this.brain.treatTipX - mouth.x) / 76);
      targetGazeY = Math.tanh((this.brain.treatTipY - (mouth.y - 18)) / 74);
    }
    this.eyeLookX = Math.max(-1.05, Math.min(1.05, this.eyeXSpring.step(targetGazeX, dt)));
    this.eyeLookY = Math.max(-1.05, Math.min(1.05, this.eyeYSpring.step(targetGazeY, dt)));

    const huffFace = this.brain.crossAmount * this.brain.crossHuffDir * 7.5;
    const lookFace = act && act.kind === 'look' ? act.side * 5.5 * actEnv : 0;
    const tailGlanceFace = this.brain.tailGlanceAmount * 7.0;
    const treatFace =
      this.brain.treatActive && this.brain.treatPhase !== 'idle'
        ? this.brain.treatPhase === 'afterglow'
          ? Math.sin(this.brain.treatLickPhase * 0.5) * 4.5
          : Math.tanh((this.brain.treatTipX - this.scene2d.catCenterX) / 88) * 10.5
        : 0;
    const targetFaceTurn = this.brain.treatActive && this.brain.treatPhase !== 'idle'
      ? treatFace
      : gx * (5.2 + curiousClamped * 3.8) * (1 - this.brain.crossAmount * 0.75) * (1 - this.brain.tailGlanceAmount * 0.7) +
        huffFace +
        lookFace +
        tailGlanceFace +
        this.spineLean * 8.0 +
        this.typingSway * 8.5 +
        pureTypingGlance * 1.5;
    this.faceTurnX = this.faceTurnSpring.step(targetFaceTurn, dt);

    this.scene2d.updateKeyAnims(dt);

    // P1/B4b: the Brain picks both paw modes (and fills frame.limbs); the Avatar does targets + IK.
    const pawDecisions = this.brain.stepLimbs(now, dt, this.leftPaw, this.rightPaw, {
      isSprite: this.catBreed === 'dafeiyu',
      gamepadActive: this.scene2d.gamepadActive,
      padHolding: this.scene2d.pad.enabled && this.scene2d.pad.points.length > 0,
      tabletActive: this.scene2d.tabletActive,
      tailActive: this.catTail.active,
      tailPressed: this.catTail.heldVks.size > 0 || this.brain.gpTailWasActive,
      tailKeyId: this.latestTailKeyId(),
    });
    this.updatePaw(this.leftPaw, dt, now, pawDecisions.left);
    this.updatePaw(this.rightPaw, dt, now, pawDecisions.right);

    this.scene2d.updateBubbles(dt, now);

    // P1/B4a: end-of-frame snapshot of the Brain's continuous params (pure read).
    this.brain.publish(now);
  }

  // ───────────── P1/B4c: BrainPort2D (the Brain's only way into the engine) ─────────────

  /**
   * The port handed to Brain2D at construction. Closures over this engine; creates no own field, so the
   * engine's state (and the baseline hash) is unchanged. Immediate intents are applied by
   * applyBrainIntent(), which performs exactly the call the Brain used to make directly.
   */
  private createBrainPort(): BrainPort2D {
    const engine = this;
    return {
      apply: (intent) => engine.applyBrainIntent(intent),
      // Same arguments as the old call (the audio trace records the argument list).
      purr: (...args) => catAudio.setPurrIntensity(...args),
      syncPeekPose: () => {
        engine.peekTransform = engine.computePeekTransform2D();
      },
      get scene() {
        return engine.scene2d;
      },
      isSprite: () => engine.catBreed === 'dafeiyu',
      isEmbedded: () => engine.embedded,
      elapsed: () => engine.elapsed,
      faceTurnX: () => engine.faceTurnX,
      spinePoint: (t, breath) => engine.spinePoint(t, breath),
      treatMouth: () => engine.getTreatMouth2D(),
      hitTestZone: (lx, ly) => engine.hitTestCatZoneLogical(lx, ly),
      nearSpritePeekHead: (relX, relY) => engine.isCursorNearDafeiyuPeekHead(relX, relY),
      clientToLogical: (clientX, clientY) => {
        const rect = engine.canvas.getBoundingClientRect();
        if (!(rect.width > 4 && rect.height > 4)) return null;
        const { offsetX, offsetY, uniformScale } = engine.getViewportTransform();
        if (!(uniformScale > 0.001)) return null;
        const pxCanvas = ((clientX - rect.left) / rect.width) * engine.canvas.width;
        const pyCanvas = ((clientY - rect.top) / rect.height) * engine.canvas.height;
        return { x: (pxCanvas - offsetX) / uniformScale, y: (pyCanvas - offsetY) / uniformScale };
      },
      tailCurve: () => engine.liveTailCurvePts,
      trackpadTouching: () => engine.scene2d.pad.enabled && engine.scene2d.pad.points.length > 0,
      wantsTreatStatus: () => Boolean(engine.onTreatUpdate),
    };
  }

  /**
   * Intent protocol v3 (P1/B5b): turn a semantic FX cue into 2D particles at the 2D rig's anchors.
   * Bodies are the v2 Brain particle literals moved verbatim (same anchors, same jitter random draws in
   * the same order, at the same moment — apply() is synchronous), so 2D is bit-for-bit unchanged.
   */
  private spawnFx2D(cue: FxCue, now: number): void {
    const push = (particle: CatFxParticle) => this.fxParticles.push(particle);
    switch (cue.fx) {
      case 'treatHeart': {
        const mouth = this.getTreatMouth2D();
        const side = cue.side;
        push({
          kind: 'heart',
          x: mouth.x + side * (36 + this.rng.next() * 14),
          y: mouth.y - 16 + this.rng.next() * 10,
          vx: side * 10,
          vy: -36 - this.rng.next() * 12,
          size: 13 + this.rng.next() * 3,
          createdAt: now,
          lifetime: 1350,
        });
        return;
      }
      case 'treatFinish': {
        const mouth = this.getTreatMouth2D();
        for (const side of [-1, 0, 1] as const) {
          push({
            kind: side === 0 ? 'sparkle' : 'heart',
            x: mouth.x + side * 38,
            y: mouth.y - 24 - (side === 0 ? 14 : 0),
            vx: side * 24,
            vy: -44,
            size: side === 0 ? 13 : 14,
            createdAt: now,
            lifetime: 1450,
          });
        }
        return;
      }
      case 'treatSwatSparkle':
        push({
          kind: 'sparkle',
          x: this.brain.treatTipX,
          y: this.brain.treatTipY - 12,
          vx: cue.side * 18,
          vy: -22,
          size: 11,
          createdAt: now,
          lifetime: 550,
        });
        return;
      case 'nameCalled': {
        const head = this.spinePoint(0.20, 0);
        for (const s of [-1, 1] as const) {
          push({ kind: 'heart', x: head.x + s * 42, y: head.y - 34, vx: s * 14, vy: -42, size: 13, createdAt: now, lifetime: 1050 });
          push({ kind: 'sparkle', x: head.x - s * 54, y: head.y - 16, vx: -s * 8, vy: -24, size: 11, createdAt: now, lifetime: 780 });
        }
        return;
      }
      case 'landDust': {
        const basePt = this.spinePoint(1.0, 0);
        for (const s of [-1, 1] as const) {
          push({
            kind: 'dust',
            x: basePt.x + s * 44,
            y: basePt.y - 2,
            vx: s * 42,
            vy: -16 - this.rng.next() * 10,
            size: 6.2,
            createdAt: now,
            lifetime: 440,
          });
        }
        return;
      }
      case 'tailPokeSparkle': {
        const tailCurve = this.liveTailCurvePts;
        const tip = tailCurve[tailCurve.length - 1] ?? {
          x: this.scene2d.catCenterX + 110,
          y: this.scene2d.catBaseY - 40,
        };
        push({ kind: 'sparkle', x: tip.x, y: tip.y - 8, vx: 14, vy: -26, size: 10, createdAt: now, lifetime: 420 });
        return;
      }
      case 'sneeze': {
        const headPt = this.spinePoint(0.24, 0);
        for (const s of [-1, 0, 1] as const) {
          push({
            kind: 'sneeze',
            x: headPt.x + this.faceTurnX * 0.7 + s * 7,
            y: headPt.y + 14,
            vx: s * 46 + (this.rng.next() - 0.5) * 14,
            vy: 12 + this.rng.next() * 14,
            size: 7.5 - Math.abs(s) * 1.4,
            createdAt: now,
            lifetime: 380,
          });
        }
        return;
      }
      case 'chinHeart': {
        const headPt = this.spinePoint(0.24, 0);
        const side = cue.side;
        push({
          kind: 'heart',
          x: headPt.x + side * (36 + this.rng.next() * 14),
          y: headPt.y + 4 + this.rng.next() * 10,
          vx: side * 8,
          vy: -32 - this.rng.next() * 12,
          size: 12 + this.rng.next() * 3,
          createdAt: now,
          lifetime: 1450,
        });
        return;
      }
      case 'groomSparkle': {
        const headPt = this.spinePoint(0.24, 0);
        for (const k of [0, 1]) {
          push({
            kind: 'sparkle',
            x: headPt.x + cue.side * (34 + k * 14),
            y: headPt.y - 10 + k * 16,
            vx: cue.side * (10 + k * 6),
            vy: -18 - k * 8,
            size: 10 - k * 2,
            createdAt: now,
            lifetime: 640,
          });
        }
        return;
      }
    }
  }

  /** Apply one immediate intent from the Brain, right now (notes/p1-intent-protocol.md §8). */
  private applyBrainIntent(intent: ImmediateIntent): void {
    switch (intent.type) {
      case 'springKick': {
        const spring =
          intent.spring === 'squash'
            ? this.squashSpring
            : intent.spring === 'earPerk'
              ? this.earPerkSpring
              : intent.spring === 'headTilt'
                ? this.headTiltSpring
                : this.deskHopSpring;
        spring.kick(intent.impulse);
        return;
      }
      case 'earTwitch':
        if (intent.side === 'left') this.earTwitchLeft = intent.amount;
        else this.earTwitchRight = intent.amount;
        return;
      case 'fx':
        this.spawnFx2D(intent.cue, intent.at);
        return;
      case 'pace':
        // No `at` = the old argument-less call (default: clock now).
        if (intent.level === 'action') {
          if (intent.at === undefined) this.wakeAction();
          else this.wakeAction(intent.at);
        } else if (intent.at === undefined) this.wakeAmbient();
        else this.wakeAmbient(intent.at);
        return;
      case 'sfx':
        switch (intent.cue) {
          case 'treatLick': catAudio.playTreatLick(); return;
          case 'treatFinish': catAudio.playTreatFinish(); return;
          case 'treatSwat': catAudio.playTreatSwat(); return;
          case 'softLand': catAudio.playSoftLand(); return;
          case 'dizzy': catAudio.playDizzy(); return;
          case 'boopSneeze': catAudio.playBoopSneeze(); return;
          case 'tailFlick':
            if (intent.onYowlStart) catAudio.playTailFlick(intent.escalated, intent.onYowlStart);
            else catAudio.playTailFlick(intent.escalated);
            return;
        }
        return;
      case 'spriteCue':
        if (intent.cue === 'privacyModeChanged') this.dafeiyu.onPrivacyModeChanged(intent.active);
        else this.dafeiyu.onPrivacyTyping();
        return;
      case 'nameTagGlint':
        this.nameTag2d.triggerGlint();
        this.nameTag2d.kick(intent.kick);
        return;
      case 'tailThumpStart':
        this.thumpPhase = 0;
        return;
      case 'zzzAt':
        this.nextZAt = intent.at;
        return;
      case 'keyVisualsReset':
        this.scene2d.bubbles.length = 0;
        for (const anim of this.scene2d.keyAnims.values()) {
          anim.pressed = false;
          anim.pressAmount = 0;
        }
        return;
      case 'keyVisualRelease': {
        const anim = this.scene2d.keyAnims.get(intent.specId);
        if (anim) anim.pressed = false;
        return;
      }
      case 'treatStatus':
        this.onTreatUpdate?.(intent.status);
        return;
      case 'interactionSync':
        this.onInteractionSync?.(intent.event);
        return;
    }
  }

  /** Key id the tail is holding (latest pressed), for BrainFrame.limbs.tail; read-only. */
  private latestTailKeyId(): string | undefined {
    let bestVk = -1;
    let bestAt = -Infinity;
    for (const vk of this.catTail.heldVks) {
      const at = this.brain.catTailHeldAt.get(vk) ?? -Infinity;
      if (at >= bestAt) {
        bestAt = at;
        bestVk = vk;
      }
    }
    if (bestVk < 0) return this.brain.gpTailWasActive ? this.brain.gpTailLastTargetKey || undefined : undefined;
    return resolveKeyByVk(bestVk, this.scene2d.keyboardLayout)?.id;
  }

  /**
   * Avatar half of the old updatePaw (P1/B4b): the mode comes from the Brain (`d`, see
   * src/brain/limbs2d.ts selectPawMode); this computes the pose target, then the follow / blend /
   * smear IK below — all unchanged.
   */
  private updatePaw(paw: PawState, dt: number, now: number, d: PawDecision): void {
    const liveMouseX = this.scene2d.mouseBaseX + this.scene2d.mouseOffsetX;
    const liveMouseY = this.scene2d.mouseBaseY + this.scene2d.mouseOffsetY;
    const sideSign = paw.side === 'left' ? -1 : 1;
    const act = this.brain.idleAct;
    const actU = act ? Math.max(0, Math.min(1, (now - act.t0) / act.dur)) : 0;

    paw.mode = d.mode;
    paw.pokeTime = d.pokeTime;
    if (d.touched) paw.lastActiveAt = now;

    switch (d.pose) {
      case 'privacy': {
        const breathNow = Math.sin(this.brain.breathPhase);
        const headPt = this.spinePoint(0.24, breathNow);
        const wShift = this.faceTurnX * 0.72;
        const cos = Math.cos(this.headTilt);
        const sin = Math.sin(this.headTilt);
        const spacing = this.customSkin ? this.customSkin.contour.eyeSpacing : 1.0;
        const eyeOffY = this.customSkin ? this.customSkin.contour.eyeOffsetY * 11.0 : 0;
        const shyPulse = Math.max(0, 1 - (now - this.brain.privacyTypingAt) / 260);
        const shyBob = Math.sin(shyPulse * Math.PI) * 3.2;
        const lx = wShift + sideSign * (22.5 * spacing - shyBob * 0.35);
        const ly = -1 + eyeOffY + 1.5 - shyBob;
        paw.target = {
          x: headPt.x + lx * cos - ly * sin,
          y: headPt.y + lx * sin + ly * cos,
        };
        break;
      }
      case 'scruff': {
        const chestSp = this.spinePoint(0.72, 0);
        const clampedSwing = Math.max(-1.6, Math.min(1.6, this.brain.scruffSwing));
        const dangleSway = clampedSwing * 7.5 + Math.sin(this.elapsed * 5.2 + sideSign * 0.7) * 2.5;
        paw.target = {
          x: chestSp.x + sideSign * 22 + dangleSway,
          y: chestSp.y + 8 + Math.abs(clampedSwing) * 2.0,
        };
        break;
      }
      case 'treat': {
        const mouth = this.getTreatMouth2D();
        if (this.brain.treatPhase === 'licking') {
          // Lift BOTH cute plush 2D paws to embrace & steady the Churu squeeze tube!
          const onLeft = this.brain.treatTipX < mouth.x - 20;
          const angle = onLeft ? Math.PI - 0.56 : 0.56;
          const gripX = this.brain.treatTipX + Math.cos(angle) * 28;
          const gripY = this.brain.treatTipY + Math.sin(angle) * 28;
          const pulse = Math.sin(this.brain.treatLickPhase + (paw.side === 'left' ? 0 : Math.PI)) * 2.4;
          paw.target = {
            x: gripX + sideSign * 19,
            y: gripY + 4 + pulse,
          };
        } else if (this.brain.treatPhase === 'impatient' && ((this.brain.treatSwatSide < 0 && paw.side === 'left') || (this.brain.treatSwatSide > 0 && paw.side === 'right'))) {
          const swatU = Math.max(0, Math.min(1, 1 - (this.brain.treatSwatUntil - now) / 950));
          const swing = Math.sin(swatU * Math.PI * 2) * (1 - swatU * 0.35);
          paw.target = {
            x: this.scene2d.catCenterX + sideSign * 30 + (this.brain.treatTipX - (this.scene2d.catCenterX + sideSign * 30)) * Math.max(0, swing),
            y: this.scene2d.catBaseY - 12 + (this.brain.treatTipY - (this.scene2d.catBaseY - 12)) * Math.abs(swing),
          };
        } else {
          // Excited alternating paw hops in anticipation!
          const phase = this.brain.treatPawBouncePhase + (paw.side === 'left' ? 0 : Math.PI);
          const hop = Math.max(0, Math.sin(phase));
          const rimY = this.scene2d.kbCenterY - this.scene2d.kbHeight * 0.38;
          paw.target = {
            x: this.scene2d.catCenterX + sideSign * 28,
            y: rimY - 6 - hop * (this.brain.treatPhase === 'approach' ? 16 : 9),
          };
        }
        break;
      }
      case 'peek': {
        // Keep internal paw anchor parked cleanly at seated idle base so exiting side-peek never flashes a floating arm!
        const baseSp = this.spinePoint(1.0, 0);
        paw.target = { x: baseSp.x + sideSign * 19, y: baseSp.y };
        paw.idleWeight = 1;
        break;
      }
      case 'groom': {
        const headPt = this.spinePoint(0.24, 0);
        const mouthX = headPt.x + this.faceTurnX * 0.55 + sideSign * 14;
        const mouthY = headPt.y + 20;
        if (actU < 0.44) {
          // Phase 1: raise paw to mouth & bob gently while licking
          const lickBeat = actU > 0.12 ? Math.sin((((actU - 0.12) / 0.32) * 2 % 1) * Math.PI) : 0;
          paw.target = {
            x: mouthX,
            y: mouthY - lickBeat * 5.5,
          };
        } else {
          // Phase 2: lift high over ear & wipe smoothly down across cheek twice!
          const wp = Math.min(1.999, ((actU - 0.44) / 0.40) * 2);
          const frac = wp % 1;
          if (frac < 0.35) {
            const u = frac / 0.35;
            paw.target = {
              x: mouthX + sideSign * 26 * u,
              y: mouthY - 52 * u,
            };
          } else {
            const u = (frac - 0.35) / 0.65;
            paw.target = {
              x: headPt.x + sideSign * (42 - u * 16),
              y: headPt.y - 34 + u * 50,
            };
          }
        }
        break;
      }
      case 'gamepad': {
        const limbs = this.scene2d.computeGamepad2DLimbs();
        paw.target = paw.side === 'left' ? limbs.left : limbs.right;
        break;
      }
      case 'stretch': {
        const kbTopY = this.scene2d.kbCenterY - this.scene2d.kbHeight * 0.28;
        const reach = this.brain.stretchAmount;
        paw.target = {
          x: this.scene2d.catCenterX + sideSign * (24 + reach * 34),
          y: this.scene2d.catBaseY + reach * (kbTopY - this.scene2d.catBaseY + 12),
        };
        break;
      }
      case 'knead': {
        const phase = this.brain.kneadPhase + (paw.side === 'left' ? 0 : Math.PI);
        const lift = Math.max(0, Math.sin(phase));
        const press = Math.max(0, -Math.sin(phase));
        const rimY = this.scene2d.kbCenterY - this.scene2d.kbHeight * 0.36;
        paw.target = {
          x: this.scene2d.catCenterX + sideSign * 28,
          y: rimY - lift * 13 + press * 3.5,
        };
        if (press > 0.72) {
          paw.impactSquash = Math.max(paw.impactSquash, press * 0.55);
        }
        break;
      }
      case 'mouse': {
        if (this.scene2d.tabletActive && this.catBreed !== 'dafeiyu') {
          const tm = this.scene2d.getTablet2DMetrics();
          paw.target = {
            x: tm.nibX + 8.5,
            y: tm.nibY - 12.5 + this.scene2d.mouseLeftPress * 3.2,
          };
        } else {
          const lrBias = this.scene2d.mouseLeftPress - this.scene2d.mouseRightPress;
          const anyClickPress = Math.max(this.scene2d.mouseLeftPress, this.scene2d.mouseRightPress, this.scene2d.mouseMiddlePress);
          // Mouse always stays cat-facing (#92): palm heel at TOP, LMB = inner/+X, RMB = outer/-X
          paw.target = this.scene2d.pad.enabled
            ? this.scene2d.padWorldPoint()
            : {
                x: liveMouseX + 1.2 + lrBias * 6.4,
                y: liveMouseY - 11.5 + anyClickPress * 3.6,
              };
        }
        break;
      }
      case 'held': {
        // Keep paw pressed down onto the held keycap until keyUp (Fixes #3)
        const heldKey = d.heldKey!;
        paw.target = { x: heldKey.x, y: heldKey.y };
        break;
      }
      case 'curled':
        paw.target = this.getLiveCurledPawPos(paw, 0);
        break;
      case 'idle': {
        const baseSp = this.spinePoint(1.0, 0);
        paw.target = { x: baseSp.x + (paw.side === 'left' ? -19 : 19), y: baseSp.y };
        break;
      }
      case 'keep':
        break;
    }

    // Unconditionally stable, framerate-independent tracking (ZERO Euler spring overshoot at any FPS!)
    const followRate =
      paw.mode === 'poke'
        ? 42
        : paw.mode === 'gamepad'
          ? 38
          : paw.mode === 'mouse'
            ? 32
            : paw.mode === 'curled'
              ? 30
              : paw.mode === 'privacy'
                ? 28
                : paw.mode === 'groom' || paw.mode === 'knead' || paw.mode === 'scruff'
                  ? 24
                  : 26;
    const follow = 1 - Math.exp(-followRate * dt);
    paw.pos.x += (paw.target.x - paw.pos.x) * follow;
    paw.pos.y += (paw.target.y - paw.pos.y) * follow;
    paw.vel.x = 0;
    paw.vel.y = 0;

    // Retract-then-seat / retract-then-curl + instant opaque extend (#126):
    // 1) When extending into an active arm (poke/mouse/etc.), drop idle/curl immediately so the
    //    extending arm is 100% solid opaque instead of double-exposing with the chest/idle leg.
    // 2) When returning to idle/curled, wait until the arm is actually back near the torso/chest
    //    before blending in seated leg lines or curled paw — zero floating translucent afterimages.
    const distToTarget = Math.hypot(paw.target.x - paw.pos.x, paw.target.y - paw.pos.y);
    const wantIdle = paw.mode === 'idle' && (paw.idleWeight > 0.25 || distToTarget < 14) ? 1 : 0;
    const wantCurl = paw.mode === 'curled' && (paw.curlWeight > 0.25 || distToTarget < 18) ? 1 : 0;
    const settleRate = 1 - Math.exp(-32 * dt);
    if (paw.mode !== 'idle') {
      paw.idleWeight = 0;
    } else {
      paw.idleWeight += (wantIdle - paw.idleWeight) * settleRate;
    }
    if (paw.mode !== 'curled') {
      paw.curlWeight = 0;
    } else {
      paw.curlWeight += (wantCurl - paw.curlWeight) * settleRate;
    }
    if (paw.idleWeight > 0.992) paw.idleWeight = 1;
    else if (paw.idleWeight < 0.008) paw.idleWeight = 0;
    if (paw.curlWeight > 0.992) paw.curlWeight = 1;
    else if (paw.curlWeight < 0.008) paw.curlWeight = 0;

    // Hard guarantee: while poking a key, paw tip stays strictly on top of the keyboard surface
    if (paw.mode === 'poke') {
      const clamped = this.scene2d.clampToKeyboardSurface(paw.pos);
      if (clamped.y < paw.pos.y || Math.abs(clamped.x - paw.pos.x) > 0.01) {
        paw.pos.x = clamped.x;
        paw.pos.y = Math.min(paw.pos.y, clamped.y);
      }
    }

    paw.impactSquash = Math.max(0, paw.impactSquash - dt * 7.5);

    const smearDecay = paw.mode === 'idle' || paw.mode === 'curled' ? 14.0 : 3.8;
    for (const s of paw.smears) {
      s.alpha -= dt * smearDecay;
    }
    paw.smears = paw.smears.filter((s) => s.alpha > 0.02);
  }

  // ---- High-fidelity true-scale rendering ----

  private render(): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    if (this.chromaKeyBg) {
      ctx.fillStyle = this.chromaKeyBg;
      ctx.fillRect(0, 0, cw, ch);
    } else {
      ctx.clearRect(0, 0, cw, ch);
    }

    ctx.save();
    const { offsetX, offsetY, uniformScale } = this.getViewportTransform();
    ctx.translate(offsetX, offsetY);
    ctx.scale(uniformScale, uniformScale);

    const breath = Math.sin(this.brain.breathPhase) * (1.0 + this.brain.sleepAmount * 0.65);
    const purrShift = this.brain.squintAmount > 0.4 ? Math.sin(this.elapsed * 22) * 0.45 * this.brain.squintAmount : 0;

    if (this.catBreed === 'dafeiyu') {
      const now = this.clock.now();
      const layout = this.buildDaFeiYuLayout();
      const peekP = Math.max(0, Math.min(1, this.brain.peekAmount));

      // Layer 1: BigFish sprite & Live2D eyes (rotated out cleanly from the screen border while peeking)
      ctx.save();
      if (peekP > 0.004) {
        const { tx, ty, rot, pivotX, pivotY } = this.peekTransform;
        ctx.translate(pivotX + tx, pivotY + ty);
        ctx.rotate(rot);
        ctx.translate(-pivotX, -pivotY);
      }
      this.dafeiyu.renderBody(ctx, now, layout, peekP);
      ctx.restore();

      // Layer 2: Mini mouse & mechanical keyboard (slide & fade cleanly away in Edge Peek Mode)
      if (peekP < 0.78) {
        this.scene2d.renderLayer('behindAvatar', ctx, peekP, 'sprite');
      }

      // Layer 3: Keyboard arms & whale slap fade smoothly out as she hides on the screen edge
      if (peekP < 0.35) {
        ctx.save();
        if (peekP > 0.004) {
          const { tx, ty, rot, pivotX, pivotY } = this.peekTransform;
          ctx.translate(pivotX + tx, pivotY + ty);
          ctx.rotate(rot);
          ctx.translate(-pivotX, -pivotY);
        }
        if (peekP > 0.01) {
          ctx.globalAlpha = Math.max(0, 1 - peekP * 3.0);
        }
        this.dafeiyu.renderForeground(ctx, this.lastDt, now, layout);
        if (this.brain.treatPopScale > 0.01) {
          this.scene2d.renderLayer('frontOfAvatar', ctx);
        }
        ctx.restore();
      }

      // Layer 4: Screen-border-aligned chibi sailor hands wrapping flush around the vertical left/right edge
      if (peekP > 0.22) {
        const s = Math.max(0.001, uniformScale);
        const leftEdge = -offsetX / s;
        const rightEdge = (cw - offsetX) / s;
        const topEdge = -offsetY / s;
        const bottomEdge = (ch - offsetY) / s;
        const midY = (topEdge + bottomEdge) * 0.5;
        const isLeft = this.brain.peekVisualEdge === 'left';
        const edgeX = isLeft ? leftEdge : rightEdge;
        this.dafeiyu.renderEdgePeekHands(ctx, edgeX, midY, isLeft, peekP, now);
      }

      // Layer 5: Keycap bubbles & mouse click badges (hidden while peeking)
      if (this.showKeyBubbles && !this.brain.privacyMode && peekP < 0.4) {
        this.scene2d.renderLayer('overlay', ctx);
      }
      ctx.restore();
      return;
    }

    // Layer 1: Desk peripherals (Plan A flat-on-desk 2D Gamepad OR Mini mouse / drawing tablet & mechanical keyboard!)
    // Drawn in Layer 1 BEFORE drawTail (Layer 2) & drawPaw (Layer 4) so BOTH paws and the 3rd-hand tail render cleanly ON TOP!
    const peekP = Math.max(0, Math.min(1, this.brain.peekAmount));
    if (peekP < 0.78) {
      this.scene2d.renderLayer('behindAvatar', ctx, peekP, 'cat');
    }

    // Apply Edge-Peek transform to cat + paws + FX so ONLY the cat head & gripping paws peek cleanly from the screen border!
    ctx.save();
    if (peekP > 0.004) {
      const { tx, ty, rot, pivotX, pivotY } = this.peekTransform;
      ctx.translate(pivotX + tx, pivotY + ty);
      ctx.rotate(rot);
      ctx.translate(-pivotX, -pivotY);
    }

    // Layer 2: Plush cat tail (tucks away cleanly when peeking from edge!)
    if (peekP < 0.55) {
      ctx.save();
      if (peekP > 0.02) ctx.globalAlpha = Math.max(0, 1 - peekP * 1.9);
      this.drawTail(ctx);
      ctx.restore();
    }

    // Layer 3: Exact measured spine-deformable cat silhouette (ears, cheeks, neck, pear belly, grounded hind feet, eyes & tiny whiskers)
    this.drawCatBody(ctx, breath, purrShift);

    // Helper for 2D Cat Collar Name Tag:
    // Normally drawn AFTER front arms so mouse-reaching/typing shoulder caps never bite into the fish tag;
    // when paws cover the eyes (privacy mode) or hug a Churu treat stick, keep collar behind paws & treat.
    const drawCollarNameTag = () => {
      if (!this.nameTag2d.isCollarActive()) return;
      const neckPt = this.spinePoint(0.38, breath);
      this.nameTag2d.step(this.lastDt, neckPt.x + purrShift, this.brain.scruffSwing, this.brain.scruffAmount);
      const chub = this.customSkin?.contour.bodyChubbiness ?? 1.0;
      this.nameTag2d.drawCollarTag(ctx, neckPt.x + purrShift, neckPt.y, 52 * chub, this.headTilt);
    };
    const pawsCoverCollar =
      this.brain.privacyMode ||
      this.leftPaw.mode === 'privacy' ||
      this.rightPaw.mode === 'privacy' ||
      this.leftPaw.mode === 'groom' ||
      this.rightPaw.mode === 'groom' ||
      this.brain.treatPopScale > 0.01;

    if (pawsCoverCollar) {
      drawCollarNameTag();
    }

    // Layer 4: True-scale velvety cat paws (tapered idle legs / Plan A gamepad paws / edge-gripping peek paws / poking / grooming / hugging Churu treat!)
    if (!this.scene2d.gamepadActive && this.scene2d.tabletActive && peekP < 0.78) {
      this.drawTabletStylus(ctx, peekP);
    }
    if (this.brain.treatPopScale > 0.01 && peekP < 0.35) {
      this.scene2d.renderLayer('frontOfAvatar', ctx);
    }
    this.drawPaw(ctx, this.leftPaw, breath);
    this.drawPaw(ctx, this.rightPaw, breath);

    if (!pawsCoverCollar) {
      drawCollarNameTag();
    }

    // Layer 4.5: Alive cat comic FX (anger 💢 mark, tail-slam starburst & dust puffs, sleepy Zzz, chin hearts, groom sparkles)
    this.drawCatAliveFx(ctx, this.clock.now(), breath);
    ctx.restore();

    // Layer 4.8: Screen-edge-aligned 2D gripping paws hugging flush around the vertical left/right screen border!
    if (peekP > 0.22) {
      this.drawScreenEdgePeekPaws(ctx, peekP);
    }

    // Layer 5: Organic bouncing 3D keycap bubbles & crisp mouse click badges (hidden while peeking or holding gamepad)
    if (this.showKeyBubbles && !this.brain.privacyMode && !this.scene2d.gamepadActive && peekP < 0.4) {
      this.scene2d.renderLayer('overlay', ctx);
    }

    ctx.restore();
  }

  private onTailDeskSlam(now: number): void {
    this.lastSlamAt = now;
    const hipRight = this.spinePoint(0.84, 0);
    const slamX = Math.min(this.scene2d.logicalW - 22, hipRight.x + 132);
    const slamY = hipRight.y + 30;

    // Comic white starburst impact + 3 playful dust puffs!
    this.fxParticles.push({
      kind: 'bang',
      x: slamX,
      y: slamY - 4,
      vx: 0,
      vy: -8,
      size: 16,
      createdAt: now,
      lifetime: 240,
    });
    for (const s of [-1, 0, 1]) {
      this.fxParticles.push({
        kind: 'dust',
        x: slamX + s * 6,
        y: slamY,
        vx: s * 36 + (this.rng.next() - 0.5) * 14,
        vy: -24 - this.rng.next() * 18,
        size: 6.5 + this.rng.next() * 2.5,
        createdAt: now,
        lifetime: 460,
      });
    }
    this.deskHopSpring.kick(-38);
    this.squashSpring.kick(2.4);
  }

  private drawCatAliveFx(ctx: CanvasRenderingContext2D, now: number, breath: number): void {
    // 1) Pulsing comic anger vein (💢) beside upper head when grumpy/cross
    if (this.brain.crossAmount > 0.12 && !this.brain.privacyMode) {
      const headPt = this.spinePoint(0.18, breath);
      const slamPulse = 1 + 0.24 * Math.max(0, 1 - (now - this.lastSlamAt) / 250);
      const sc = this.brain.crossAmount * slamPulse;
      ctx.save();
      ctx.translate(headPt.x - 57 + this.faceTurnX * 0.4, headPt.y - 34);
      ctx.rotate(-0.14);
      ctx.scale(sc, sc);
      ctx.globalAlpha = Math.min(1, this.brain.crossAmount * 1.1);
      ctx.lineCap = 'round';
      const drawVein = (color: string, width: number) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        const r = 5.2;
        const off = 6.0;
        ctx.beginPath();
        ctx.arc(-off, -off, r, 0.05 * Math.PI, 0.45 * Math.PI);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(off, -off, r, 0.55 * Math.PI, 0.95 * Math.PI);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(off, off, r, 1.05 * Math.PI, 1.45 * Math.PI);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-off, off, r, 1.55 * Math.PI, 1.95 * Math.PI);
        ctx.stroke();
      };
      drawVein('#fbfaf3', 5.2);
      drawVein('#e2483d', 2.6);
      ctx.restore();
    }

    // 1b) Orbiting golden dizzy stars halo above the head when shaken dizzy!
    if (this.brain.dizzyAmount > 0.08 && !this.brain.privacyMode && this.catBreed !== 'dafeiyu') {
      const headPt = this.spinePoint(0.14, breath);
      const cx = headPt.x + this.faceTurnX * 0.35;
      const cy = headPt.y - 30;
      const fade = Math.min(1, this.brain.dizzyAmount * 1.15);
      ctx.save();
      ctx.globalAlpha = fade * 0.42;
      ctx.strokeStyle = '#ffe566';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 42, 11.5, this.headTilt * 0.45, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      for (let i = 0; i < 3; i++) {
        const ang = this.brain.dizzyStarPhase + (i * Math.PI * 2) / 3;
        const depth = 0.5 + 0.5 * Math.sin(ang);
        const sx = cx + Math.cos(ang) * 42;
        const sy = cy + Math.sin(ang) * 11.5;
        const rOuter = (6.4 + depth * 2.6) * (0.65 + 0.35 * fade);
        const rInner = rOuter * 0.44;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(this.brain.dizzyStarPhase * 1.3 + i);
        ctx.globalAlpha = fade * (0.58 + 0.42 * depth);
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
          const rad = k % 2 === 0 ? rOuter : rInner;
          const px = Math.cos(a) * rad;
          const py = Math.sin(a) * rad;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = '#ffe14d';
        ctx.strokeStyle = '#251d14';
        ctx.lineWidth = 1.6;
        ctx.lineJoin = 'round';
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // 2) Impact starburst ('bang'), dust puffs ('dust'), sleepy 'Z' ('z'), chin hearts ('heart'), groom sparkles ('sparkle'), sneeze puffs ('sneeze')
    for (const fx of this.fxParticles) {
      const age = now - fx.createdAt;
      const u = Math.max(0, Math.min(1, age / fx.lifetime));
      ctx.save();
      if (fx.kind === 'bang') {
        const s = fx.size * (0.55 + 0.65 * Math.min(1, u / 0.35));
        const alpha = u < 0.45 ? 1 : Math.max(0, 1 - (u - 0.45) / 0.55);
        ctx.globalAlpha = alpha;
        ctx.translate(fx.x, fx.y);
        ctx.beginPath();
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const rad = i % 2 === 0 ? s : s * 0.46;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fillStyle = '#fbfaf3';
        ctx.strokeStyle = '#1d1d1b';
        ctx.lineWidth = 2.0;
        ctx.fill();
        ctx.stroke();
      } else if (fx.kind === 'dust') {
        const r = fx.size * (0.65 + 0.85 * u);
        ctx.globalAlpha = 0.85 * (1 - u);
        ctx.fillStyle = '#f4f1e6';
        ctx.strokeStyle = '#b9b4a4';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (fx.kind === 'z') {
        const swayX = Math.sin(age * 0.0028) * 6.5;
        const sc = 0.72 + u * 0.55;
        const alpha = Math.min(1, u / 0.16) * Math.max(0, Math.min(1, (1 - u) / 0.25));
        ctx.globalAlpha = alpha;
        ctx.translate(fx.x + swayX, fx.y);
        ctx.scale(sc, sc);
        ctx.font = '800 18px "Comic Sans MS", "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 4.2;
        ctx.strokeStyle = '#1d1d1b';
        ctx.strokeText('Z', 0, 0);
        ctx.fillStyle = '#fbfaf3';
        ctx.fillText('Z', 0, 0);
      } else if (fx.kind === 'heart') {
        const swayX = Math.sin(age * 0.0055) * 5.0;
        const pop = Math.min(1, u / 0.18);
        const sc = (0.65 + 0.45 * pop) * (1 - u * 0.15);
        const alpha = pop * Math.max(0, Math.min(1, (1 - u) / 0.30));
        ctx.globalAlpha = alpha;
        ctx.translate(fx.x + swayX, fx.y);
        ctx.scale(sc, sc);
        const r = fx.size * 0.55;
        ctx.beginPath();
        ctx.moveTo(0, r * 0.9);
        ctx.bezierCurveTo(-r * 1.45, -r * 0.1, -r * 1.1, -r * 1.35, 0, -r * 0.45);
        ctx.bezierCurveTo(r * 1.1, -r * 1.35, r * 1.45, -r * 0.1, 0, r * 0.9);
        ctx.closePath();
        ctx.fillStyle = '#ffcb52';
        ctx.strokeStyle = '#241f1c';
        ctx.lineWidth = 1.9;
        ctx.lineJoin = 'round';
        ctx.fill();
        ctx.stroke();
      } else if (fx.kind === 'sparkle') {
        const pop = Math.sin(u * Math.PI);
        const s = fx.size * (0.4 + 0.75 * pop);
        ctx.globalAlpha = Math.max(0, pop);
        ctx.translate(fx.x, fx.y);
        ctx.rotate(u * 0.75);
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const rad = i % 2 === 0 ? s : s * 0.28;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fillStyle = '#fff5b8';
        ctx.strokeStyle = '#332e22';
        ctx.lineWidth = 1.35;
        ctx.fill();
        ctx.stroke();
      } else if (fx.kind === 'sneeze') {
        const sc = 0.55 + u * 0.8;
        ctx.globalAlpha = Math.max(0, (1 - u) * 0.92);
        ctx.translate(fx.x, fx.y);
        ctx.scale(sc, sc);
        ctx.strokeStyle = '#fbfaf3';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, fx.size * 0.55, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#e7f5ff';
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawTail(ctx: CanvasRenderingContext2D): void {
    // Exact ORIG 0.3s resting tail S-hook, smoothly morphing into:
    //  1) playful arched swan-neck pat onto near-tail keys (catTail.reach),
    //  2) grumpy 3-beat rhythmic desk-thump (crossAmount),
    //  3) cozy tucked sleeping curl (sleepAmount), and
    //  4) subtle curious tip twitch / idle fidget flick!
    const now = this.clock.now();
    const act = this.brain.idleAct;
    const actU = act ? Math.max(0, Math.min(1, (now - act.t0) / act.dur)) : 0;
    const tailFlick = act && act.kind === 'tail' ? Math.sin(actU * Math.PI * 2) * 7.5 : 0;
    // 拍板 11 (P1/B5): happy wag — fast side-to-side swish of the tail tip (the procedural cat always has a tail).
    const wagAmt = this.brain.wag.amount;
    const wagSwish = wagAmt > 0 ? Math.sin(this.elapsed * WAG_RATE) * 16 * wagAmt : 0;
    const curiousTwitch =
      this.brain.curiousAmount > 0.05
        ? Math.sin(this.elapsed * 14.5) * 4.2 * Math.min(1, this.brain.curiousAmount)
        : 0;
    const swayAmp = (1.4 + this.brain.typingEnergy * 2.2) * (1 - this.brain.sleepAmount * 0.85);
    const gentleDrift = Math.sin(this.brain.tailDriftPhase) * swayAmp;
    const hipRight = this.spinePoint(0.84, 0);

    const startX = hipRight.x + 56;
    const startY = hipRight.y - 2 + this.brain.sleepAmount * 14;
    let restCp1X = startX + 34;
    let restCp1Y = startY + 4 + gentleDrift * 0.25;
    let restCp2X = startX + 38;
    let restCp2Y = startY - 34 + gentleDrift * 0.45;
    let restEndX = startX + 70 + gentleDrift * 0.35 + tailFlick * 0.4 + wagSwish;
    let restEndY = startY - 35 + gentleDrift + tailFlick + curiousTwitch - Math.abs(wagSwish) * 0.35;

    // Sleepy cozy curl: tucks low and forward beside the cat's hip
    if (this.brain.sleepAmount > 0.01) {
      const sl = this.brain.sleepAmount;
      const slCp1X = startX + 42;
      const slCp1Y = startY + 14;
      const slCp2X = startX + 54;
      const slCp2Y = startY + 28;
      const slEndX = startX + 26;
      const slEndY = startY + 26;
      restCp1X += (slCp1X - restCp1X) * sl;
      restCp1Y += (slCp1Y - restCp1Y) * sl;
      restCp2X += (slCp2X - restCp2X) * sl;
      restCp2Y += (slCp2Y - restCp2Y) * sl;
      restEndX += (slEndX - restEndX) * sl;
      restEndY += (slEndY - restEndY) * sl;
    }

    // Happy high question-mark tail during big stretch!
    if (this.brain.stretchAmount > 0.01) {
      const st = this.brain.stretchAmount;
      const quiver = Math.sin(this.elapsed * 20) * 3.2 * st;
      restCp1X += (startX + 24 - restCp1X) * st;
      restCp1Y += (startY - 26 - restCp1Y) * st;
      restCp2X += (startX + 44 - restCp2X) * st;
      restCp2Y += (startY - 76 - restCp2Y) * st;
      restEndX += (startX + 26 + quiver - restEndX) * st;
      restEndY += (startY - 82 - restEndY) * st;
    }

    // Scruffed dangle: limp lower tail swaying with drag inertia!
    if (this.brain.scruffAmount > 0.01) {
      const sc = Math.min(1, this.brain.scruffAmount);
      const sw = this.brain.scruffSwing * 36;
      restCp1X += (startX + 22 + sw * 0.4 - restCp1X) * sc;
      restCp1Y += (startY + 20 - restCp1Y) * sc;
      restCp2X += (startX + 28 + sw * 0.8 - restCp2X) * sc;
      restCp2Y += (startY + 42 - restCp2Y) * sc;
      restEndX += (startX + 18 + sw - restEndX) * sc;
      restEndY += (startY + 52 - restEndY) * sc;
    }

    // Tail poke recoil: snaps tightly curled inward toward the hip!
    if (this.brain.tailRecoil > 0.01) {
      const tr = Math.min(1, this.brain.tailRecoil);
      restCp1X += (startX + 14 - restCp1X) * tr;
      restCp1Y += (startY + 12 - restCp1Y) * tr;
      restCp2X += (startX + 18 - restCp2X) * tr;
      restCp2Y += (startY + 22 - restCp2Y) * tr;
      restEndX += (startX - 4 - restEndX) * tr;
      restEndY += (startY + 18 - restEndY) * tr;
    }

    // Grumpy 3-beat desk-thump pose when cross (lifts up smoothly, slams down onto desk!)
    const r = Math.max(0, Math.min(1, this.catTail.reach));
    const smoothR = r * r * (3 - 2 * r);
    const thumpBlend = this.brain.crossAmount * (1 - smoothR);
    if (thumpBlend > 0.01) {
      const lift = this.thumpLift;
      const lash = this.thumpLash;
      const maxEdge = this.scene2d.logicalW - 18;
      const thCp1X = Math.min(maxEdge, startX + 36);
      const thCp1Y = startY + 14 - lift * 16;
      const thCp2X = Math.min(maxEdge, startX + 64 - lift * 10);
      const thCp2Y = startY + 24 - lift * 52;
      const thEndX = Math.min(maxEdge, startX + 78 - lift * 16 + lash * 6);
      const thEndY = startY + 30 - lift * 76;
      restCp1X += (thCp1X - restCp1X) * thumpBlend;
      restCp1Y += (thCp1Y - restCp1Y) * thumpBlend;
      restCp2X += (thCp2X - restCp2X) * thumpBlend;
      restCp2Y += (thCp2Y - restCp2Y) * thumpBlend;
      restEndX += (thEndX - restEndX) * thumpBlend;
      restEndY += (thEndY - restEndY) * thumpBlend;
    }

    const patEndX = this.catTail.tipX;
    const patEndY = this.catTail.tipY - this.catTail.hover - 2;
    const maxEdgeX = this.scene2d.logicalW - 14;
    // Near-right keys keep the iconic high swan-neck arch; far-left keys sweep smoothly around the
    // right hip and glide across the front keyboard deck below the cat's belly (zero body clipping!).
    const crossLeft = this.tailCrossLeft;
    const isGpFrontTrigger = this.scene2d.gamepadActive && patEndY > this.scene2d.kbCenterY + 18;
    const isGpFaceDpad = this.scene2d.gamepadActive && !isGpFrontTrigger;
    const nearCp1X = Math.min(maxEdgeX, Math.max(startX + (isGpFaceDpad ? 56 : 44), patEndX + 32));
    const nearCp1Y = isGpFaceDpad ? startY + 26 : startY - 12 - this.catTail.hover * 0.35;
    const nearCp2X = Math.min(maxEdgeX, Math.max(startX + (isGpFaceDpad ? 62 : 54), patEndX + 44));
    const nearCp2Y = isGpFaceDpad
      ? patEndY + 26
      : Math.min(startY + 24, (startY + patEndY) * 0.5 - 30 - this.catTail.hover * 0.55);

    const farCp1X = Math.min(maxEdgeX, startX + 56);
    const farCp1Y = startY + 36 - this.catTail.hover * 0.25;
    const farCp2X = (startX + patEndX) * 0.5 + 24;
    const farCp2Y = isGpFrontTrigger
      ? Math.max(patEndY + 16, this.scene2d.kbCenterY + 42)
      : Math.max(this.scene2d.kbCenterY - this.scene2d.kbHeight * 0.34, patEndY - 22 - this.catTail.hover * 0.45);

    const patCp1X = nearCp1X + (farCp1X - nearCp1X) * crossLeft;
    const patCp1Y = nearCp1Y + (farCp1Y - nearCp1Y) * crossLeft;
    const patCp2X = nearCp2X + (farCp2X - nearCp2X) * crossLeft;
    const patCp2Y = nearCp2Y + (farCp2Y - nearCp2Y) * crossLeft;

    const cp1X = restCp1X + (patCp1X - restCp1X) * smoothR;
    const cp1Y = restCp1Y + (patCp1Y - restCp1Y) * smoothR;
    const cp2X = restCp2X + (patCp2X - restCp2X) * smoothR;
    const cp2Y = restCp2Y + (patCp2Y - restCp2Y) * smoothR;
    const endX = restEndX + (patEndX - restEndX) * smoothR;
    const endY = restEndY + (patEndY - restEndY) * smoothR;
    const tipAngle = Math.atan2(endY - cp2Y, endX - cp2X);
    const tipSquash = this.catTail.impactSquash * smoothR;

    // Cache live sampled points along the visible tail for pixel-exact tail-poke hit testing!
    this.liveTailCurvePts = [];
    for (const u of [0.22, 0.36, 0.50, 0.64, 0.78, 0.90, 1.0]) {
      const m = 1 - u;
      this.liveTailCurvePts.push({
        x: m * m * m * startX + 3 * m * m * u * cp1X + 3 * m * u * u * cp2X + u * u * u * endX,
        y: m * m * m * startY + 3 * m * m * u * cp1Y + 3 * m * u * u * cp2Y + u * u * u * endY,
      });
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Subtle tactile contact shadow directly on the keycap when the tail pats down!
    if (smoothR > 0.35) {
      const prox = Math.max(0, 1 - this.catTail.hover / 28);
      const shadowA = smoothR * prox * 0.34;
      if (shadowA > 0.02) {
        ctx.fillStyle = `rgba(18, 22, 32, ${shadowA.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(
          this.catTail.tipX,
          this.catTail.tipY + 3.5,
          12.5 + tipSquash * 3.5,
          6.2 + tipSquash * 1.4,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }

    if (this.customSkin) {
      const s = this.customSkin;
      const tailW = s.tailFluffy ? 20.0 : 16.0;
      if (s.outlineColor) {
        if (!this.chromaKeyBg) {
          ctx.shadowColor = 'rgba(30, 32, 40, 0.22)';
          ctx.shadowBlur = 0; /* perf: no per-frame blur */
          ctx.shadowOffsetY = 1.5;
        }
        ctx.strokeStyle = s.outlineColor;
        ctx.lineWidth = tailW + 3.4;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.bezierCurveTo(cp1X, cp1Y, cp2X, cp2Y, endX, endY);
        ctx.stroke();
        ctx.shadowBlur =0; /* perf: no per-frame blur */
        ctx.shadowOffsetY = 0;
      } else if (!this.chromaKeyBg) {
        ctx.shadowColor = 'rgba(18, 17, 18, 0.42)';
        ctx.shadowBlur = 0; /* perf: no per-frame blur */
      }

      const tailGrad = ctx.createLinearGradient(startX, startY, endX, endY);
      tailGrad.addColorStop(0.0, s.tailColor);
      tailGrad.addColorStop(1.0, s.tailTipColor);
      ctx.strokeStyle = tailGrad;
      ctx.lineWidth = tailW;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.bezierCurveTo(cp1X, cp1Y, cp2X, cp2Y, endX, endY);
      ctx.stroke();

      if (s.tailFluffy) {
        ctx.fillStyle = s.tailTipColor;
        ctx.beginPath();
        ctx.ellipse(
          endX + Math.cos(tipAngle) * 1.2,
          endY + Math.sin(tipAngle) * 1.2,
          11.8 * (1 + tipSquash * 0.14),
          10.2 * (1 - tipSquash * 0.10),
          tipAngle,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      } else if (tipSquash > 0.05) {
        ctx.fillStyle = s.tailTipColor;
        ctx.beginPath();
        ctx.ellipse(
          endX,
          endY,
          tailW * 0.54 * (1 + tipSquash * 0.16),
          tailW * 0.50 * (1 - tipSquash * 0.12),
          tipAngle,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }

      // Cute tabby tail rings when tailStripes is enabled!
      if (s.tailStripes && (s.stripeColor || s.tailTipColor)) {
        const ringColor = s.stripeColor || s.tailTipColor;
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 3.2;
        ctx.shadowBlur =0; /* perf: no per-frame blur */
        for (const t of [0.24, 0.44, 0.64, 0.82]) {
          const mt = 1 - t;
          const bx =
            mt * mt * mt * startX +
            3 * mt * mt * t * cp1X +
            3 * mt * t * t * cp2X +
            t * t * t * endX;
          const by =
            mt * mt * mt * startY +
            3 * mt * mt * t * cp1Y +
            3 * mt * t * t * cp2Y +
            t * t * t * endY;
          const tx =
            3 * mt * mt * (cp1X - startX) +
            6 * mt * t * (cp2X - cp1X) +
            3 * t * t * (endX - cp2X);
          const ty =
            3 * mt * mt * (cp1Y - startY) +
            6 * mt * t * (cp2Y - cp1Y) +
            3 * t * t * (endY - cp2Y);
          const tLen = Math.max(1, Math.hypot(tx, ty));
          const nx = (-ty / tLen) * (tailW * 0.42);
          const ny = (tx / tLen) * (tailW * 0.42);
          ctx.beginPath();
          ctx.moveTo(bx - nx, by - ny);
          ctx.lineTo(bx + nx, by + ny);
          ctx.stroke();
        }
      }

      ctx.restore();
      return;
    }

    if (this.catBreed === 'ragdoll') {
      // Plush bushy warm cocoa-taupe Ragdoll plume tail matching the real cat photo!
      if (!this.chromaKeyBg) {
        ctx.shadowColor = 'rgba(48, 38, 30, 0.22)';
        ctx.shadowBlur = 0; /* perf: no per-frame blur */
        ctx.shadowOffsetY = 1.5;
      }
      ctx.strokeStyle = '#4e4239';
      ctx.lineWidth = 23.5;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.bezierCurveTo(cp1X, cp1Y, cp2X, cp2Y, endX, endY);
      ctx.stroke();

      ctx.shadowBlur =0; /* perf: no per-frame blur */
      ctx.shadowOffsetY = 0;
      const tailGrad = ctx.createLinearGradient(startX, startY, endX, endY);
      tailGrad.addColorStop(0.0, '#8d7e6f');
      tailGrad.addColorStop(0.5, '#726356');
      tailGrad.addColorStop(1.0, '#584b40');
      ctx.strokeStyle = tailGrad;
      ctx.lineWidth = 20.2;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.bezierCurveTo(cp1X, cp1Y, cp2X, cp2Y, endX, endY);
      ctx.stroke();

      // Bushy warm cocoa-taupe plume tip puff
      ctx.fillStyle = '#584b40';
      ctx.beginPath();
      ctx.ellipse(
        endX + Math.cos(tipAngle) * 1.2,
        endY + Math.sin(tipAngle) * 1.2,
        12.2 * (1 + tipSquash * 0.14),
        10.6 * (1 - tipSquash * 0.10),
        tipAngle,
        0,
        Math.PI * 2,
      );
      ctx.fill();

      // Soft warm creamy sheen along upper fluff curve
      ctx.strokeStyle = 'rgba(246, 240, 232, 0.26)';
      ctx.lineWidth = 5.0;
      ctx.beginPath();
      ctx.moveTo(startX + 4, startY - 4);
      ctx.bezierCurveTo(cp1X - 2, cp1Y - 4, cp2X - 3, cp2Y - 4, endX - 3, endY - 4);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#141314';
      ctx.lineWidth = 16.0;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.bezierCurveTo(cp1X, cp1Y, cp2X, cp2Y, endX, endY);
      ctx.stroke();

      if (tipSquash > 0.05) {
        ctx.fillStyle = '#141314';
        ctx.beginPath();
        ctx.ellipse(
          endX,
          endY,
          8.8 * (1 + tipSquash * 0.16),
          8.0 * (1 - tipSquash * 0.12),
          tipAngle,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawCatBody(ctx: CanvasRenderingContext2D, breath: number, purrShift: number): void {
    if (this.customSkin) {
      this.drawCustomCatBody(ctx, this.customSkin, breath, purrShift);
      return;
    }
    const isRagdoll = this.catBreed === 'ragdoll';
    const catBlack = '#141314';
    const inkOutline = '#5d5148';

    // Evaluate measured left & right silhouette points deformed by flexible cat spine + unified head tilt!
    const leftPts: Vec2[] = [];
    const rightPts: Vec2[] = [];
    const scruffSlim = Math.min(1, this.brain.scruffAmount) * 0.14;
    const bellySwell = 1 + this.typingHunch * 0.04 + this.brain.sleepAmount * 0.085 - scruffSlim;
    const headCenter = this.spinePoint(0.24, breath);
    const hcx = headCenter.x + purrShift;
    const hcy = headCenter.y;

    for (const slice of BODY_SLICES) {
      const sp = this.spinePoint(slice.t, breath);
      const widen = slice.t > 0.45 ? bellySwell : 1;
      const hw = slice.hw * widen;

      if (slice.t <= 0.38) {
        const tiltW = slice.t <= 0.30 ? 1.0 : (0.42 - slice.t) / 0.12;
        const ang = this.headTilt * tiltW;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const relY = sp.y - hcy;
        const lx0 = sp.x + purrShift - hw - hcx;
        const rx0 = sp.x + purrShift + hw - hcx;
        leftPts.push({
          x: hcx + lx0 * cosA - relY * sinA,
          y: hcy + lx0 * sinA + relY * cosA,
        });
        rightPts.push({
          x: hcx + rx0 * cosA - relY * sinA,
          y: hcy + rx0 * sinA + relY * cosA,
        });
      } else {
        leftPts.push({ x: sp.x + purrShift - hw, y: sp.y });
        rightPts.push({ x: sp.x + purrShift + hw, y: sp.y });
      }
    }

    const crownRelY = this.spinePoint(0.11, breath).y - hcy;
    const crownPt = {
      x: hcx - crownRelY * Math.sin(this.headTilt),
      y: hcy + crownRelY * Math.cos(this.headTilt),
    };
    const basePt = this.spinePoint(1.0, breath);

    ctx.save();
    if (isRagdoll && !this.chromaKeyBg) {
      ctx.shadowColor = 'rgba(26, 30, 40, 0.24)';
      ctx.shadowBlur = 0; /* perf: no per-frame blur */
      ctx.shadowOffsetY = 2;
    }

    // 1) Cute rounded grounded hind paws always rendered in seated posture (dangle softly when scruffed!)
    ctx.fillStyle = isRagdoll ? '#f7f5f0' : catBlack;
    ctx.strokeStyle = inkOutline;
    ctx.lineWidth = 1.9;
    const scruffFootDrop = Math.min(1, this.brain.scruffAmount) * 12.0;
    const scruffFootSway = Math.min(1, this.brain.scruffAmount) * this.brain.scruffSwing * 14;
    const scruffFootRot = Math.min(1, this.brain.scruffAmount) * this.brain.scruffSwing * 0.24;
    const scruffFootScaleX = 1 - Math.min(1, this.brain.scruffAmount) * 0.14;
    const scruffFootScaleY = 1 + Math.min(1, this.brain.scruffAmount) * 0.24;
    for (const [fx, fy, rx, ry] of [
      [basePt.x - 42 + scruffFootSway, basePt.y - 3 + scruffFootDrop, 14.5 * scruffFootScaleX, 11.5 * scruffFootScaleY],
      [basePt.x + 32 + scruffFootSway, basePt.y - 1 + scruffFootDrop, 15.0 * scruffFootScaleX, 11.5 * scruffFootScaleY],
    ]) {
      ctx.beginPath();
      ctx.ellipse(fx, fy, rx, ry, scruffFootRot, 0, Math.PI * 2);
      ctx.fill();
      if (isRagdoll) {
        ctx.save();
        ctx.shadowBlur =0; /* perf: no per-frame blur */
        ctx.shadowOffsetY = 0;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2) Build exact smooth spline through measured silhouette slices (left top -> right top -> right down -> bottom -> left up)!
    const traceBodyPath = () => {
      ctx.beginPath();
      const crownCos = Math.cos(this.headTilt);
      const crownSin = Math.sin(this.headTilt);
      ctx.moveTo(leftPts[0].x + 14 * crownCos + 6 * crownSin, leftPts[0].y + 14 * crownSin - 6 * crownCos);
      ctx.quadraticCurveTo(crownPt.x, crownPt.y - 2, rightPts[0].x - 14 * crownCos + 6 * crownSin, rightPts[0].y - 14 * crownSin - 6 * crownCos);

      ctx.lineTo(rightPts[0].x, rightPts[0].y);
      for (let i = 0; i < rightPts.length - 1; i++) {
        const p0 = rightPts[i];
        const p1 = rightPts[i + 1];
        const mx = (p0.x + p1.x) * 0.5;
        const my = (p0.y + p1.y) * 0.5;
        ctx.quadraticCurveTo(p0.x, p0.y, mx, my);
      }
      const lastR = rightPts[rightPts.length - 1];
      ctx.lineTo(lastR.x, lastR.y);

      const lastL = leftPts[leftPts.length - 1];
      ctx.quadraticCurveTo(basePt.x + purrShift, basePt.y + 6, lastL.x, lastL.y);

      for (let i = leftPts.length - 1; i > 0; i--) {
        const p0 = leftPts[i];
        const p1 = leftPts[i - 1];
        const mx = (p0.x + p1.x) * 0.5;
        const my = (p0.y + p1.y) * 0.5;
        ctx.quadraticCurveTo(p0.x, p0.y, mx, my);
      }
      ctx.lineTo(leftPts[0].x, leftPts[0].y);
      ctx.closePath();
    };

    traceBodyPath();
    if (isRagdoll) {
      // Warm creamy ivory base coat matching the real fluffy Ragdoll photo!
      const furGrad = ctx.createRadialGradient(hcx, hcy + 68, 18, basePt.x, basePt.y - 60, 148);
      furGrad.addColorStop(0.0, '#fbf9f3');
      furGrad.addColorStop(0.68, '#f4f0e6');
      furGrad.addColorStop(1.0, '#e8e2d6');
      ctx.fillStyle = furGrad;
      ctx.fill();

      // Paint custom warm milk-tea taupe Ragdoll markings clipped cleanly inside the body silhouette!
      ctx.save();
      ctx.shadowBlur =0; /* perf: no per-frame blur */
      ctx.shadowOffsetY = 0;
      ctx.clip();

      // 2a) Plush warm taupe-brown lower flanks / hips wrapping around both outer thighs (matches photo!)
      const ragUpper = this.spinePoint(0.50, breath);
      const ragLower = this.spinePoint(0.92, breath);
      const ragTorsoTilt = Math.atan2(ragUpper.x - ragLower.x, Math.max(1, ragLower.y - ragUpper.y));
      const midTorso = this.spinePoint(0.72, breath);
      for (const sgn of [-1, 1]) {
        const flankGrad = ctx.createRadialGradient(
          midTorso.x + purrShift + sgn * 70,
          midTorso.y + 8,
          14,
          midTorso.x + purrShift + sgn * 50,
          midTorso.y + 10,
          72,
        );
        flankGrad.addColorStop(0.0, 'rgba(130, 115, 100, 0.78)');
        flankGrad.addColorStop(0.50, 'rgba(156, 141, 126, 0.45)');
        flankGrad.addColorStop(0.82, 'rgba(178, 165, 150, 0.14)');
        flankGrad.addColorStop(1.0, 'rgba(190, 178, 164, 0.0)');
        ctx.fillStyle = flankGrad;
        ctx.beginPath();
        ctx.ellipse(midTorso.x + purrShift + sgn * 60, midTorso.y + 8, 52, 84, sgn * -0.14 + ragTorsoTilt, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2b) Subtle fluffy creamy-white chest lion-mane fur tufts under chin
      const neckSp = this.spinePoint(0.47, breath);
      ctx.strokeStyle = 'rgba(182, 170, 156, 0.36)';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(neckSp.x + purrShift, neckSp.y - 2, 34, 0.22 * Math.PI, 0.78 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(neckSp.x + purrShift - 16, neckSp.y + 18, 14, 0.18 * Math.PI, 0.72 * Math.PI);
      ctx.arc(neckSp.x + purrShift + 16, neckSp.y + 18, 14, 0.28 * Math.PI, 0.82 * Math.PI);
      ctx.stroke();

      // 2c) Custom warm milk-tea taupe crown cap & wide fluffy creamy-white blaze (1:1 match to user's real Ragdoll photos!)
      ctx.save();
      ctx.translate(hcx, hcy);
      ctx.rotate(this.headTilt);

      const maskShift = this.faceTurnX * 0.72;
      // Rich warm latte-taupe head mask covering crown, ears base, temples & outer cheeks
      const capGrad = ctx.createLinearGradient(0, -40, 0, 22);
      capGrad.addColorStop(0.0, '#8d7d6e');
      capGrad.addColorStop(0.42, '#9e8e7f');
      capGrad.addColorStop(0.84, '#b3a495');
      capGrad.addColorStop(1.0, 'rgba(186, 173, 158, 0.14)');

      ctx.fillStyle = capGrad;
      ctx.shadowColor = 'rgba(138, 122, 108, 0.45)';
      ctx.shadowBlur = 0; /* perf: no per-frame blur */

      // Full warm milk-tea head mask curving around outer eyes & cheeks, opening into a wide soft fluffy white blaze!
      ctx.beginPath();
      ctx.moveTo(-74, -44);
      ctx.lineTo(74, -44);
      ctx.lineTo(70, 20);
      ctx.quadraticCurveTo(maskShift + 42, 18, maskShift + 26, 9);
      ctx.quadraticCurveTo(maskShift + 17, 0, maskShift + 13.5, -13);
      // Soft wide fluffy dome peak of the creamy-white blaze between the brows (warm latte bridge stays connected across forehead!)
      ctx.quadraticCurveTo(maskShift + 7, -21.5, maskShift, -22.5);
      ctx.quadraticCurveTo(maskShift - 7, -21.5, maskShift - 13.5, -13);
      ctx.quadraticCurveTo(maskShift - 17, 0, maskShift - 26, 9);
      ctx.quadraticCurveTo(maskShift - 42, 18, -70, 20);
      ctx.closePath();
      ctx.fill();

      // Lighter warm champagne-beige soft forehead bridge highlight right between the ears (exact match to close-up photo!)
      ctx.shadowBlur = 0; /* perf: no per-frame blur */
      ctx.fillStyle = 'rgba(208, 194, 176, 0.58)';
      ctx.beginPath();
      ctx.ellipse(maskShift, -32, 18, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      // Deeper warm taupe-brown shading along outer temples below both ears
      ctx.fillStyle = 'rgba(116, 100, 86, 0.40)';
      ctx.beginPath();
      ctx.ellipse(-44 + maskShift * 0.4, -10, 21, 22, -0.18, 0, Math.PI * 2);
      ctx.ellipse(44 + maskShift * 0.4, -10, 21, 22, 0.18, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore(); // end mask head-space
      ctx.restore(); // end body clip

      // Clean refined soft warm-brown body outline so creamy fur pops crisply on BOTH light & dark wallpapers!
      ctx.save();
      ctx.shadowBlur =0; /* perf: no per-frame blur */
      ctx.shadowOffsetY = 0;
      traceBodyPath();
      ctx.strokeStyle = inkOutline;
      ctx.lineWidth = 1.8;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = catBlack;
      ctx.fill();
    }

    // 3) Compact plush rounded cat ears matching ORIG 0.3s exact height (shorter & cuter, no tall rabbit ears!)
    ctx.save();
    ctx.translate(hcx, hcy);
    ctx.rotate(this.headTilt);

    const nowEar = this.clock.now();
    const earAct = this.brain.idleAct;
    const earActU = earAct && earAct.kind === 'ear' ? Math.max(0, Math.min(1, (nowEar - earAct.t0) / earAct.dur)) : 0;
    const lFlick = earAct && earAct.kind === 'ear' && earAct.side === -1 ? Math.sin(earActU * Math.PI * 3) * 0.24 * (1 - earActU) : 0;
    const rFlick = earAct && earAct.kind === 'ear' && earAct.side === 1 ? Math.sin(earActU * Math.PI * 3) * 0.24 * (1 - earActU) : 0;
    const lTwitch = Math.sin(this.earTwitchLeft * Math.PI) * 0.12 + lFlick + this.brain.groomEarPressLeft * 0.44;
    const rTwitch = Math.sin(this.earTwitchRight * Math.PI) * 0.12 + rFlick + this.brain.groomEarPressRight * 0.44;
    const earPerk = this.earPerkSpring.x; // +0.16 curious/perky, -0.58 airplane ears!
    const airplaneDrop = Math.max(0, -earPerk) * 11;
    const airplaneSpread = Math.max(0, -earPerk) * 6;

    const drawOneEar = (sideSign: -1 | 1, twitch: number) => {
      ctx.save();
      ctx.translate(sideSign * (33 + airplaneSpread) + this.faceTurnX * 0.18, -28 + airplaneDrop);
      ctx.rotate(sideSign * (0.08 - earPerk + twitch));

      const earPath = () => {
        ctx.beginPath();
        ctx.moveTo(sideSign * 19, 20);
        ctx.bezierCurveTo(sideSign * 19, -8, sideSign * 12, -23, sideSign * 3, -21);
        ctx.bezierCurveTo(sideSign * -8, -18, sideSign * -16, -6, sideSign * -21, 8);
        ctx.closePath();
      };

      if (isRagdoll) {
        // Rich dark espresso-taupe ear rims fading to soft warm latte base (1:1 match to user's real cat!)
        const earGrad = ctx.createLinearGradient(0, -23, 0, 18);
        earGrad.addColorStop(0.0, '#463b33');
        earGrad.addColorStop(0.42, '#625449');
        earGrad.addColorStop(0.82, '#8b7c6e');
        earGrad.addColorStop(1.0, '#9c8d7e');
        ctx.fillStyle = earGrad;
        earPath();
        ctx.fill();

        // Stroke outer ear rim cleanly (open at bottom skull merge so there is zero seam line!)
        ctx.save();
        ctx.shadowBlur =0; /* perf: no per-frame blur */
        ctx.shadowOffsetY = 0;
        ctx.strokeStyle = '#473c34';
        ctx.lineWidth = 1.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sideSign * 19, 17);
        ctx.bezierCurveTo(sideSign * 19, -8, sideSign * 12, -23, sideSign * 3, -21);
        ctx.bezierCurveTo(sideSign * -8, -18, sideSign * -16, -6, sideSign * -19, 5);
        ctx.stroke();

        // Soft warm dusty-blush cream inner ear
        ctx.fillStyle = '#dec4be';
        ctx.beginPath();
        ctx.moveTo(sideSign * 11, 10);
        ctx.bezierCurveTo(sideSign * 11, -3, sideSign * 7, -13, sideSign * 2, -11);
        ctx.bezierCurveTo(sideSign * -4, -9, sideSign * -9, -1, sideSign * -10, 8);
        ctx.closePath();
        ctx.fill();

        // Fluffy creamy-white Ragdoll ear furnishings
        ctx.strokeStyle = 'rgba(252, 249, 242, 0.90)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sideSign * -7, 6);
        ctx.quadraticCurveTo(sideSign * -1, 3, sideSign * 5, 6);
        ctx.moveTo(sideSign * -4, 10);
        ctx.quadraticCurveTo(sideSign * 2, 7.5, sideSign * 8, 10);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.fillStyle = catBlack;
        earPath();
        ctx.fill();
      }
      ctx.restore();
    };

    this.drawHeadphonesBack(ctx);
    drawOneEar(-1, lTwitch);
    drawOneEar(1, rTwitch);

    ctx.shadowBlur =0; /* perf: no per-frame blur */
    ctx.shadowOffsetY = 0;

    const wShift = this.faceTurnX * 0.72;

    // 4) Ragdoll rosy petting/chin/treat blush + adorable tiny pink nose & gentle kitten smile (morphs smoothly for yawn & groom lick!)
    const blushBoost = Math.max(this.brain.squintAmount, this.brain.chinAmount * 1.15, this.brain.kneadAmount * 0.85, this.brain.treatBlissAmt * 1.25);
    if (isRagdoll) {
      if (blushBoost > 0.12) {
        ctx.fillStyle = `rgba(244, 146, 166, ${(0.44 * Math.min(1.25, blushBoost)).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(wShift - 30, 13, 8.5, 4.6, -0.08, 0, Math.PI * 2);
        ctx.ellipse(wShift + 30, 13, 8.5, 4.6, 0.08, 0, Math.PI * 2);
        ctx.fill();
      }

      // Cute rosy-pink Ragdoll nose centered neatly inside the snow-white inverted-V blaze (scrunches up gently on Boop, Yawn, Yowl & Treat sniff!)
      const mouthOpen = Math.max(this.brain.yawnAmount, this.brain.tailYowlAmount);
      const treatSniffY =
        this.brain.treatPhase === 'approach'
          ? Math.sin(this.brain.treatSniffPhase) * 1.1
          : this.brain.treatPhase === 'licking'
            ? Math.sin(this.brain.treatLickPhase) * 0.8
            : 0;
      const noseWiggleY = -1.4 * this.brain.boopCrossEye - 1.3 * Math.max(this.brain.yawnAmount, this.brain.tailYowlAmount * 0.85) + treatSniffY;
      ctx.fillStyle = '#ee8e9e';
      ctx.beginPath();
      ctx.moveTo(wShift - 4.1, 9.6 + noseWiggleY);
      ctx.quadraticCurveTo(wShift, 8.5 + noseWiggleY, wShift + 4.1, 9.6 + noseWiggleY);
      ctx.quadraticCurveTo(wShift + 3.2, 13.8 + noseWiggleY, wShift, 14.3 + noseWiggleY);
      ctx.quadraticCurveTo(wShift - 3.2, 13.8 + noseWiggleY, wShift - 4.1, 9.6 + noseWiggleY);
      ctx.closePath();
      ctx.fill();

      // Delicate cute kitten "w" mouth (hides smoothly while big yawn / "老吴~" yowl mouth is open)
      if (mouthOpen < 0.12) {
        ctx.save();
        ctx.globalAlpha = 1 - mouthOpen / 0.12;
        ctx.strokeStyle = 'rgba(72, 77, 92, 0.80)';
        ctx.lineWidth = 1.35;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(wShift - 5.8, 16.6);
        ctx.quadraticCurveTo(wShift - 2.9, 19.6, wShift, 16.4);
        ctx.quadraticCurveTo(wShift + 2.9, 19.6, wShift + 5.8, 16.6);
        ctx.stroke();
        ctx.restore();
      }
    } else if (this.brain.chinAmount > 0.2 || this.brain.privacyClose > 0.22 || this.brain.treatBlissAmt > 0.16) {
      // Subtle cozy/shy warm cheek glow on Black Cat during chin scratch, treat bliss, or privacy paw-cover!
      const blushAmt = Math.max(this.brain.chinAmount, this.brain.privacyClose * 0.95, this.brain.treatBlissAmt * 1.25);
      const blushY = this.brain.privacyClose > 0.22 ? 17.5 : 14;
      ctx.fillStyle = `rgba(255, 168, 186, ${(0.34 * blushAmt).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(wShift - 30, blushY, 7.8, 4.2, -0.08, 0, Math.PI * 2);
      ctx.ellipse(wShift + 30, blushY, 7.8, 4.2, 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
    this.drawYawnOrLickMouth(ctx, wShift, isRagdoll ? '#473c34' : '#582937');

    // 5) Delicate wispy cheek whiskers adapting to 2.5D head turn
    ctx.strokeStyle = isRagdoll ? 'rgba(98, 86, 76, 0.52)' : 'rgba(205, 208, 214, 0.54)';
    ctx.lineWidth = isRagdoll ? 1.15 : 1.05;
    ctx.lineCap = 'round';
    const leftLen = Math.max(8, 12 - this.faceTurnX * 0.55);
    const rightLen = Math.max(8, 12 + this.faceTurnX * 0.55);
    for (let i = 0; i < 3; i++) {
      const wy = 16 + i * 5.0;
      const slant = 2.0 + i * 1.1;
      ctx.beginPath();
      ctx.moveTo(-34 + wShift, wy);
      ctx.lineTo(-34 + wShift - leftLen, wy + slant);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(34 + wShift, wy);
      ctx.lineTo(34 + wShift + rightLen, wy + slant);
      ctx.stroke();
    }

    // 6) Expressive eyes (lemon-chartreuse for Black Cat / luminous sapphire-blue for Ragdoll!)
    this.drawEyes(ctx, wShift, -1);
    this.drawHeadphonesFront(ctx);

    ctx.restore(); // end head

    ctx.restore();
  }

  private getHeadphoneLedColors(): { ring: string; glow: string; mic: string } {
    const rgbMix = 0.5 + 0.5 * Math.sin(this.elapsed * 2.3 + this.brain.typingEnergy * 2.0);
    const pulse = 0.88 + 0.12 * Math.sin(this.elapsed * 5.2) + this.brain.typingEnergy * 0.14;
    const t = rgbMix * 0.58;
    const r = Math.min(255, Math.round((212 * (1 - t) + 61 * t) * pulse));
    const g = Math.min(255, Math.round((245 * (1 - t) + 242 * t) * pulse));
    const b = Math.min(255, Math.round((61 * (1 - t) + 232 * t) * pulse));
    return {
      ring: `rgb(${r}, ${g}, ${b})`,
      glow: `rgba(${r}, ${g}, ${b}, 0.58)`,
      mic: `rgba(82, 247, 212, ${(0.82 + 0.18 * Math.sin(this.elapsed * 3.8)).toFixed(2)})`,
    };
  }

  /** Pass 1 (behind ears): sleek arched padded gaming headband + titanium sliders! */
  private drawHeadphonesBack(ctx: CanvasRenderingContext2D): void {
    const hs = Math.max(0, Math.min(1.18, this.headsetSpring.x));
    if (hs <= 0.015) return;

    const settled = Math.min(1, hs);
    const dropY = -(1 - settled) * 38;
    const sc = 0.86 + 0.14 * settled + Math.max(0, hs - 1) * 0.12;

    ctx.save();
    ctx.globalAlpha = Math.min(1, settled * 1.45);
    ctx.translate(0, dropY);
    ctx.scale(sc, sc);
    ctx.shadowBlur =0; /* perf: no per-frame blur */
    ctx.shadowOffsetY = 0;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const traceArch = (inset = 0) => {
      ctx.beginPath();
      ctx.moveTo(-64 + inset * 0.7, 4);
      ctx.bezierCurveTo(-66 + inset * 0.7, -34 + inset, -34, -56 + inset, 0, -56 + inset);
      ctx.bezierCurveTo(34, -56 + inset, 66 - inset * 0.7, -34 + inset, 64 - inset * 0.7, 4);
    };

    // Subtle light specular outline so headband reads crisply even on pure Black Cat!
    traceArch(0);
    ctx.strokeStyle = '#6f7e99';
    ctx.lineWidth = 12.2;
    ctx.stroke();

    // Matte-charcoal outer headband shell
    traceArch(0);
    ctx.strokeStyle = '#242a36';
    ctx.lineWidth = 10.0;
    ctx.stroke();

    // Soft top satin highlight along crown
    ctx.beginPath();
    ctx.moveTo(-26, -54.2);
    ctx.quadraticCurveTo(0, -58.5, 26, -54.2);
    ctx.strokeStyle = 'rgba(216, 228, 248, 0.36)';
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // Plush under-crown inner foam pad
    ctx.beginPath();
    ctx.moveTo(-28, -48.5);
    ctx.quadraticCurveTo(0, -52.5, 28, -48.5);
    ctx.strokeStyle = '#3b4454';
    ctx.lineWidth = 5.4;
    ctx.stroke();

    // Brushed-titanium lower side slider brackets
    for (const s of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(s * 62.5, -14);
      ctx.lineTo(s * 64.0, 2);
      ctx.strokeStyle = '#a2afc4';
      ctx.lineWidth = 6.2;
      ctx.stroke();
    }

    ctx.restore();
  }

  /** Pass 2 (in front of cheeks): plush over-ear cups, glowing LED rings & curved boom mic! */
  private drawHeadphonesFront(ctx: CanvasRenderingContext2D): void {
    const hs = Math.max(0, Math.min(1.18, this.headsetSpring.x));
    if (hs <= 0.015) return;

    const settled = Math.min(1, hs);
    const dropY = -(1 - settled) * 38;
    const sc = 0.86 + 0.14 * settled + Math.max(0, hs - 1) * 0.12;
    const led = this.getHeadphoneLedColors();
    const turnShift = this.faceTurnX * 0.25;

    ctx.save();
    ctx.globalAlpha = Math.min(1, settled * 1.45);
    ctx.translate(0, dropY);
    ctx.scale(sc, sc);
    ctx.shadowBlur =0; /* perf: no per-frame blur */
    ctx.shadowOffsetY = 0;

    for (const s of [-1, 1] as const) {
      ctx.save();
      ctx.translate(s * 60 + turnShift * 0.5, 5);
      ctx.rotate(s * 0.09);

      // Inner plush memory-foam cheek cushion
      ctx.fillStyle = '#384050';
      ctx.strokeStyle = '#1b1f29';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(-s * 3.5, 0, 10.5, 19.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Domed matte-charcoal outer earcup shell
      const cupGrad = ctx.createLinearGradient(-10, -18, 10, 18);
      cupGrad.addColorStop(0.0, '#363e4f');
      cupGrad.addColorStop(0.55, '#242934');
      cupGrad.addColorStop(1.0, '#191d26');
      ctx.fillStyle = cupGrad;
      ctx.strokeStyle = '#8fa0bd';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(s * 4.2, 0, 10.2, 18.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Reactive KuroCat-lime / electric-cyan gaming LED ring!
      ctx.save();
      ctx.shadowColor = led.glow;
      ctx.shadowBlur = 0; /* perf: no per-frame blur */
      ctx.strokeStyle = led.ring;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(s * 6.0, 0, 5.4, 11.4, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = led.ring;
      ctx.beginPath();
      ctx.ellipse(s * 6.4, 0, 1.9, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }

    // Sleek curved flexible boom microphone from left earcup (-X) curving beside lower cheek
    const mx0 = -60 + turnShift * 0.5;
    const mxTip = -22 + this.faceTurnX * 0.55;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#5c6980';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(mx0, 14);
    ctx.quadraticCurveTo(mx0 + 6, 29, mxTip, 23);
    ctx.stroke();

    ctx.strokeStyle = '#1f242f';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(mx0, 14);
    ctx.quadraticCurveTo(mx0 + 6, 29, mxTip, 23);
    ctx.stroke();

    // Metallic swivel joint on earcup
    ctx.fillStyle = '#a2afc4';
    ctx.beginPath();
    ctx.arc(mx0, 14, 3.0, 0, Math.PI * 2);
    ctx.fill();

    // Plush charcoal foam windscreen capsule + glowing mic-live indicator dot
    ctx.fillStyle = '#333b4a';
    ctx.strokeStyle = '#73829c';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(mxTip + 2.5, 22.4, 5.6, 3.8, -0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = led.mic;
    ctx.shadowColor = led.mic;
    ctx.shadowBlur = 0; /* perf: no per-frame blur */
    ctx.beginPath();
    ctx.arc(mxTip + 6.2, 21.5, 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  /** Expressive kitten yawn or angry "老吴~" feline "ω"-lipped yowl mouth (both with soft pink tongue & proper cat muzzle!). */
  private drawYawnOrLickMouth(ctx: CanvasRenderingContext2D, cx: number, rimColor: string): void {
    const mouthOpen = Math.max(this.brain.yawnAmount, this.brain.tailYowlAmount);
    if (mouthOpen > 0.04) {
      const y = Math.min(1, mouthOpen);
      const isYowl = this.brain.tailYowlAmount > this.brain.yawnAmount;
      ctx.save();
      if (isYowl) {
        // Expressive feline "ω" upper lip + tapered rounded lower jaw: wide open for "老", pursing into cute "O" for "吴~"
        const topY = 16.8;
        const w = (4.4 + y * 5.0) * this.brain.tailYowlWidth;
        const h = 2.0 + y * 10.6;
        ctx.beginPath();
        ctx.moveTo(cx, topY + 1.3);
        ctx.quadraticCurveTo(cx + w * 0.52, topY - 0.9, cx + w, topY + 1.8);
        ctx.bezierCurveTo(cx + w * 1.06, topY + h * 0.56, cx + w * 0.68, topY + h, cx, topY + h);
        ctx.bezierCurveTo(cx - w * 0.68, topY + h, cx - w * 1.06, topY + h * 0.56, cx - w, topY + 1.8);
        ctx.quadraticCurveTo(cx - w * 0.52, topY - 0.9, cx, topY + 1.3);
        ctx.closePath();
        ctx.fillStyle = '#632234';
        ctx.fill();

        // Soft curved pink tongue nestled inside lower jaw
        ctx.save();
        ctx.clip();
        ctx.fillStyle = '#ff8fa8';
        ctx.beginPath();
        ctx.ellipse(cx, topY + h * 0.86, w * 0.72, h * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(165, 52, 82, 0.34)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(cx, topY + h * 0.58);
        ctx.lineTo(cx, topY + h * 0.95);
        ctx.stroke();
        ctx.restore();

        ctx.strokeStyle = rimColor;
        ctx.lineWidth = 1.25;
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();
        return;
      }

      const topY = 17.2; // Strictly below nose bottom (y <= 14.3), drops downward as jaw opens!
      const w = 4.2 + y * 5.2;
      const h = 2.0 + y * 11.4;
      ctx.beginPath();
      ctx.moveTo(cx, topY + 1.4);
      ctx.quadraticCurveTo(cx + w * 0.52, topY - 1.1, cx + w, topY + 2.0);
      ctx.bezierCurveTo(cx + w * 1.12, topY + h * 0.58, cx + w * 0.72, topY + h, cx, topY + h);
      ctx.bezierCurveTo(cx - w * 0.72, topY + h, cx - w * 1.12, topY + h * 0.58, cx - w, topY + 2.0);
      ctx.quadraticCurveTo(cx - w * 0.52, topY - 1.1, cx, topY + 1.4);
      ctx.closePath();
      ctx.fillStyle = '#6d2c3e';
      ctx.fill();

      // Cute curved pastel-pink tongue nestled snugly inside lower jaw (yawn only)
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#ff9bb3';
      ctx.beginPath();
      ctx.ellipse(cx, topY + h * 0.88, w * 0.78, h * 0.44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(180, 62, 92, 0.35)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(cx, topY + h * 0.58);
      ctx.lineTo(cx, topY + h * 0.96);
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 1.3;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
      return;
    }

    const treatTongueLick = this.brain.treatPhase === 'licking' ? 0.50 + 0.50 * Math.sin(this.brain.treatLickPhase) : 0;
    const treatLipSweep =
      this.brain.treatPhase === 'afterglow' ? Math.max(0, Math.sin(this.brain.treatLickPhase)) * 0.72 : 0;
    const treatTongueAmt = Math.max(treatTongueLick * this.brain.treatLickAmt, treatLipSweep);
    if (this.brain.groomLickAmount > 0.08 || treatTongueAmt > 0.08) {
      const useTreat = treatTongueAmt >= this.brain.groomLickAmount;
      const l = Math.min(1, useTreat ? treatTongueAmt : this.brain.groomLickAmount);
      const sweepX = useTreat && this.brain.treatPhase === 'afterglow' ? Math.sin(this.brain.treatLickPhase * 0.5) * 4.2 : 0;
      ctx.save();
      ctx.fillStyle = '#ff9bb3';
      ctx.strokeStyle = '#6c2a3a';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.ellipse(
        cx + sweepX,
        (useTreat ? 19.8 : 19.4) + l * (useTreat ? 4.2 : 2.6),
        (useTreat ? 4.4 : 3.6) * l + 1.1,
        (useTreat ? 5.2 : 4.2) * l + 1.0,
        sweepX * 0.04,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  /** Draws a crisp spinning Archimedean spiral inside the clipped 2D eye ellipse (蚊香眼 🌀). */
  private drawDizzySpiralEye(
    ctx: CanvasRenderingContext2D,
    rx: number,
    openRy: number,
    side: -1 | 1,
    strokeColor: string,
    dizzyAmt: number,
  ): void {
    const turns = 2.25;
    const maxTheta = turns * Math.PI * 2;
    const steps = 44;
    const maxR = 0.86;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, dizzyAmt));
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = Math.max(1.85, Math.min(rx, openRy) * 0.165);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const theta = u * maxTheta;
      const angle = side * theta - side * this.brain.dizzyPhase;
      const rad = u * maxR;
      const x = Math.cos(angle) * rad * rx;
      const y = Math.sin(angle) * rad * openRy;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // Subtle orbiting glossy glint
    const gx = Math.cos(this.brain.dizzyPhase * 0.45 * side) * rx * 0.34;
    const gy = Math.sin(this.brain.dizzyPhase * 0.45 * side) * openRy * 0.34;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
    ctx.beginPath();
    ctx.arc(gx, gy, Math.max(1.5, Math.min(rx, openRy) * 0.14), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawEyes(ctx: CanvasRenderingContext2D, cx: number, eyeY: number): void {
    const isRagdoll = this.catBreed === 'ragdoll';
    const nowEye = this.clock.now();
    const slowBlinkVal =
      this.brain.idleAct && this.brain.idleAct.kind === 'slowBlink'
        ? 0.92 * Math.sin(Math.max(0, Math.min(1, (nowEye - this.brain.idleAct.t0) / this.brain.idleAct.dur)) * Math.PI)
        : 0;
    const blinkVal = Math.max(this.isBlinking ? 1 - Math.abs(this.blinkProgress - 1) : 0, slowBlinkVal);
    const yawnClose = Math.min(1, this.brain.yawnAmount * 1.45);
    const stretchClose = Math.min(1, this.brain.stretchAmount * 1.25);
    const groomClose = Math.min(0.85, this.brain.groomAmount * 0.95);
    const closedness = Math.max(
      blinkVal,
      this.brain.squintAmount * 0.85,
      this.brain.privacyClose,
      this.brain.sleepAmount,
      this.brain.dozeLidClose,
      yawnClose,
      stretchClose,
      groomClose,
    );
    const curious = Math.min(1, this.brain.curiousAmount);
    const scruff = Math.min(1, this.brain.scruffAmount);
    const cross = this.brain.crossAmount;

    // Exact measured eye spacing & size from original 0.3s & 10.6s!
    const eyeXs = [cx - 23.0, cx + 23.0];
    const rx = (14.8 + this.typingHunch * 1.0) * (1 + curious * 0.06 + scruff * 0.09);
    const ry = (13.4 - this.typingHunch * 0.5) * (1 + curious * 0.09 + scruff * 0.13);

    for (let idx = 0; idx < 2; idx++) {
      const ex = eyeXs[idx];
      ctx.save();
      ctx.translate(ex, eyeY);

      if (this.brain.privacyClose > 0.45 || this.brain.sleepAmount > 0.52) {
        ctx.strokeStyle = isRagdoll ? '#212533' : '#d4f044';
        ctx.lineWidth = 2.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-13.5, -0.5);
        ctx.quadraticCurveTo(0, 5.2, 13.5, -0.5);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      // Cozy squeezed-shut happy arcs during big yawn or satisfying stretch!
      const forceOpen = this.brain.boopCrossEye > 0.05 || this.brain.dizzyAmount > 0.05;
      if (!forceOpen && (yawnClose > 0.48 || stretchClose > 0.52)) {
        ctx.strokeStyle = isRagdoll ? '#212533' : '#d4f044';
        ctx.lineWidth = 3.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-12.5, 2.0);
        ctx.quadraticCurveTo(0, -5.2, 12.5, 2.0);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      // Extra blissful upturned happy smile arcs when getting chin scratches or enjoying a Churu treat!
      if (!forceOpen && (this.brain.treatBlissAmt > 0.36 || (this.brain.chinAmount > 0.36 && blinkVal < 0.3))) {
        ctx.strokeStyle = isRagdoll ? '#212533' : '#d4f044';
        ctx.lineWidth = 2.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-13.0, 2.6);
        ctx.quadraticCurveTo(0, -4.4, 13.0, 2.6);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      if (!forceOpen && (this.brain.squintAmount > 0.38 || groomClose > 0.48) && blinkVal < 0.3) {
        if (isRagdoll) {
          // Sleek lazy drooping slits with a subtle crystal-blue underside shimmer!
          ctx.strokeStyle = 'rgba(174, 224, 255, 0.72)';
          ctx.lineWidth = 4.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-12.5, 0.2);
          ctx.quadraticCurveTo(0, 2.2, 12.5, 1.8);
          ctx.stroke();

          ctx.strokeStyle = '#212533';
          ctx.lineWidth = 2.7;
          ctx.beginPath();
          ctx.moveTo(-13.5, -0.5);
          ctx.quadraticCurveTo(0, 1.4, 13.5, 1.2);
          ctx.stroke();
        } else {
          // Exact sleek thin horizontal lazy-slanted lemon-chartreuse slits from user's reference photo (NO grey lid blob!)
          ctx.strokeStyle = '#d4f044';
          ctx.lineWidth = 2.9;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-13.5, -0.5);
          ctx.quadraticCurveTo(0, 1.4, 13.5, 1.2);
          ctx.stroke();
        }
        ctx.restore();
        continue;
      }

      const closednessEff = this.brain.dizzyAmount > 0.05 ? 0 : closedness;
      const openRy = Math.max(1.2, ry * (1 - closednessEff));
      const curiousTilt = (idx === 0 ? -0.1 : 0.1) * (0.25 + this.typingHunch * 0.75) * (1 - scruff * 0.8);
      ctx.rotate(curiousTilt);

      const suspLid = Math.max(this.brain.tailGlanceAmount * 0.45, this.brain.treatImpatientAmt * 0.62);
      const hasGrumpyLid = this.brain.dizzyAmount < 0.2 && (cross > 0.04 || suspLid > 0.04);
      const lidEff = Math.max(cross, suspLid);
      const innerDrop = -openRy + openRy * 0.90 * lidEff;
      const outerDrop = -openRy + openRy * 0.56 * lidEff;
      const leftDrop = idx === 0 ? outerDrop : innerDrop;
      const rightDrop = idx === 0 ? innerDrop : outerDrop;

      // Clip the eye cleanly below the slanted grumpy eyelid so underlying fur / bicolor masks show through seamlessly!
      ctx.save();
      if (hasGrumpyLid) {
        ctx.beginPath();
        ctx.moveTo(-rx - 4, leftDrop);
        ctx.lineTo(rx + 4, rightDrop);
        ctx.lineTo(rx + 4, openRy + 4);
        ctx.lineTo(-rx - 4, openRy + 4);
        ctx.closePath();
        ctx.clip();
      }

      if (isRagdoll) {
        // Gentle soulful sky-cerulean Ragdoll eyes (warm & lifelike, matching user's Ragdoll!)
        const irisGrad = ctx.createLinearGradient(0, -openRy, 0, openRy);
        irisGrad.addColorStop(0.0, '#2c5594');
        irisGrad.addColorStop(0.50, '#5a94d6');
        irisGrad.addColorStop(1.0, '#a3d2f2');
        ctx.fillStyle = irisGrad;
      } else {
        ctx.fillStyle = '#d4f044';
      }

      ctx.beginPath();
      ctx.ellipse(0, 0, rx, openRy, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.clip();

      if (openRy > 3.2) {
        const normalAlpha = 1 - this.brain.dizzyAmount;
        if (normalAlpha > 0.02) {
          ctx.save();
          if (normalAlpha < 0.99) ctx.globalAlpha *= normalAlpha;
          // Dilated huge round pupils when Curious/Scruffed, slightly tightened on Boop surprise, narrow slits when Cross!
          const boopShrink = 1 - this.brain.boopCrossEye * 0.26;
          const pupilRx = Math.min(
            rx - 2.4,
            (6.2 + curious * 4.2 + scruff * 3.4 + this.brain.typingEnergy * 0.8) * (1 - cross * 0.34) * boopShrink,
          );
          const pupilRy = Math.min(
            openRy - 1.4,
            (8.8 + curious * 1.9 + scruff * 2.2) * (1 - cross * 0.08) * boopShrink,
          );
          // Scale normalized gaze (-1..+1) smoothly into available travel room (never sticks on a clamp wall!)
          const maxTravelX = Math.max(2.6, rx - pupilRx - 1.0);
          const maxTravelY = Math.max(2.2, openRy - pupilRy - 0.6);
          const crossEyeDir = idx === 0 ? 1 : -1;
          const gazeXEff =
            this.eyeLookX * (1 - this.brain.boopCrossEye) + crossEyeDir * 1.0 * this.brain.boopCrossEye;
          const gazeYEff =
            this.eyeLookY * (1 - this.brain.boopCrossEye) + 0.48 * this.brain.boopCrossEye;
          const px = Math.max(-maxTravelX, Math.min(maxTravelX, gazeXEff * maxTravelX));
          const py = Math.max(-maxTravelY, Math.min(maxTravelY, gazeYEff * maxTravelY));

          ctx.fillStyle = isRagdoll ? '#101624' : '#0e0e10';
          ctx.beginPath();
          ctx.ellipse(px, py, pupilRx, pupilRy, 0, 0, Math.PI * 2);
          ctx.fill();

          const sparkleBoost = Math.max(curious, scruff * 0.75, this.brain.boopCrossEye * 0.65);
          if (isRagdoll || sparkleBoost > 0.25) {
            // Crisp glossy starlight catchlights (always on Ragdoll, plus sparkles on Black Cat when curious/scruffed/booped!)
            const ca = isRagdoll ? 0.94 : Math.min(0.92, sparkleBoost * 0.95);
            ctx.fillStyle = `rgba(255, 255, 255, ${ca.toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(px - 3.6 - sparkleBoost * 0.8, py - 4.0 - sparkleBoost * 0.5, 2.5 + sparkleBoost * 0.7, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = `rgba(255, 255, 255, ${(ca * 0.76).toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(px + 3.2, py + 3.2, 1.2 + sparkleBoost * 0.4, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
        if (this.brain.dizzyAmount > 0.02) {
          this.drawDizzySpiralEye(ctx, rx, openRy, idx === 0 ? -1 : 1, isRagdoll ? '#101624' : '#0e0e10', this.brain.dizzyAmount);
        }
      }

      ctx.restore();

      if (isRagdoll && openRy > 2.2) {
        // Delicate velvety eye rim so sapphire iris frames cleanly inside the blue-grey mask
        ctx.strokeStyle = 'rgba(34, 39, 54, 0.85)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, openRy, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore(); // end grumpy eyelid clip

      if (hasGrumpyLid && isRagdoll && openRy > 2.2) {
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(0, 0, rx + 0.9, openRy + 0.9, 0, 0, Math.PI * 2);
        ctx.clip();
        ctx.strokeStyle = 'rgba(34, 39, 54, 0.88)';
        ctx.lineWidth = 1.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-rx - 2, leftDrop);
        ctx.lineTo(rx + 2, rightDrop);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }
  }

  private drawTabletStylus(ctx: CanvasRenderingContext2D, peekP: number): void {
    const tm = this.scene2d.getTablet2DMetrics();
    const colors = this.scene2d.getMouseButtonColors();
    const holding = this.leftPaw.mode === 'mouse';
    const press = this.scene2d.mouseLeftPress;
    const hoverLift = holding ? (1 - press) * 3.0 : 0;

    ctx.save();
    if (peekP > 0.01) {
      ctx.globalAlpha = Math.max(0, 1 - peekP * 1.35);
      ctx.translate(0, peekP * 54);
    }
    if (holding) {
      ctx.translate(tm.nibX, tm.nibY - hoverLift);
      ctx.rotate(-0.44 - press * 0.08);
    } else {
      // Resting neatly diagonally across the tablet when paw is tucked on belly
      ctx.translate(tm.cx + 4, tm.cy + 8);
      ctx.rotate(-1.26);
    }

    // Soft pen shadow on pad when pressed close
    ctx.fillStyle = `rgba(0, 0, 0, ${(0.18 + press * 0.16).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(2, 1.5 + hoverLift * 0.5, 4.2, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tapered stylus nib touching (0, 0)
    ctx.fillStyle = '#f2f4f8';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-1.3, -3.5);
    ctx.lineTo(1.3, -3.5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#171920';
    ctx.beginPath();
    ctx.moveTo(-1.3, -3.5);
    ctx.lineTo(-3.1, -10.5);
    ctx.lineTo(3.1, -10.5);
    ctx.lineTo(1.3, -3.5);
    ctx.closePath();
    ctx.fill();

    // Accent collar ring
    ctx.fillStyle = colors.left;
    ctx.fillRect(-3.2, -12.8, 6.4, 2.4);

    // Matte ergonomic pen barrel (cool graphite + specular edge so it pops clearly on black cat & dark wallpapers!)
    ctx.fillStyle = '#565e73';
    this.roundRect(ctx, -3.3, -41.5, 6.6, 29.0, 3.1);
    ctx.fill();
    ctx.fillStyle = 'rgba(216, 226, 245, 0.34)';
    this.roundRect(ctx, -2.0, -39.5, 1.5, 25.0, 0.75);
    ctx.fill();

    // Soft dark rubber grip band + tiny side button
    ctx.fillStyle = '#252a36';
    ctx.fillRect(-3.3, -23.0, 6.6, 10.2);
    ctx.fillStyle = '#9aa4bc';
    this.roundRect(ctx, 1.4, -21.5, 1.7, 5.4, 0.85);
    ctx.fill();

    // Crisp pen outline so it reads super cleanly over dark & light backgrounds
    ctx.strokeStyle = '#13151b';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-3.3, -10.5);
    ctx.lineTo(-3.3, -38.5);
    ctx.arc(0, -38.5, 3.3, Math.PI, 0);
    ctx.lineTo(3.3, -10.5);
    ctx.closePath();
    ctx.stroke();

    ctx.restore();
  }

  /**
   * True-scale plush velvety cat arm & chubby rounded paw ball (1:1 match to reference photo & 8.3s / 13.2s / 31.0s!)
   */
  private drawPlumpCatArm(
    ctx: CanvasRenderingContext2D,
    side: 'left' | 'right',
    sx: number,
    sy: number,
    px: number,
    py: number,
    squash: number,
    withCrease: boolean,
    isSmear = false,
  ): void {
    const dx = px - sx;
    const dy = py - sy;
    const len = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;

    const wristDist = Math.max(6, len - 8);
    const wx = sx + ux * wristDist;
    const wy = sy + uy * wristDist;

    // Cute chubby plush proportions!
    const rShoulder = 15.0;
    const rWrist = 10.6;
    const pawRx = 14.8 * (1 + squash * 0.14);
    const pawRy = 12.0 * (1 - squash * 0.12);

    if (this.customSkin) {
      this.drawCustomPlumpArm(ctx, this.customSkin, side, sx, sy, px, py, squash, withCrease, isSmear);
      return;
    }

    const isRagdoll = this.catBreed === 'ragdoll';
    ctx.save();

    // Subtle organic plush kitten-arm bow (avoids stiff straight broomstick look!)
    const bowSide = side === 'left' ? -1 : 1;
    const bowAmp = Math.min(7.5, len * 0.052);
    const midX = (sx + wx) * 0.5 + bowSide * bowAmp * Math.abs(uy);
    const midY = (sy + wy) * 0.5 + bowAmp * 0.45 * Math.abs(ux);

    if (isRagdoll) {
      // Seamless pure creamy snow-white Ragdoll mitten arm melting smoothly out of the white chest!
      const armGrad = ctx.createLinearGradient(sx, sy, px, py);
      if (isSmear) {
        armGrad.addColorStop(0.0, 'rgba(249, 246, 239, 0.0)');
        armGrad.addColorStop(0.45, 'rgba(249, 246, 239, 0.0)');
        armGrad.addColorStop(0.75, 'rgba(249, 246, 239, 0.58)');
        armGrad.addColorStop(1.0, 'rgba(252, 250, 244, 0.85)');
      } else {
        armGrad.addColorStop(0.0, 'rgba(226, 219, 208, 0.0)');
        armGrad.addColorStop(0.11, 'rgba(232, 226, 216, 1.0)');
        armGrad.addColorStop(0.32, '#f5f1e8');
        armGrad.addColorStop(0.62, '#f9f6ef');
        armGrad.addColorStop(1.0, '#fcfaf4');
      }

      ctx.fillStyle = armGrad;

      // Tapered snow-white arm silhouette (NO dark shadow smudge over the white chest!)
      const traceArmPath = () => {
        ctx.beginPath();
        ctx.moveTo(sx + nx * rShoulder, sy + ny * rShoulder);
        ctx.quadraticCurveTo(
          midX + nx * (rShoulder * 0.86),
          midY + ny * (rShoulder * 0.86),
          wx + nx * rWrist,
          wy + ny * rWrist,
        );
        ctx.lineTo(wx - nx * rWrist, wy - ny * rWrist);
        ctx.quadraticCurveTo(
          midX - nx * (rShoulder * 0.86),
          midY - ny * (rShoulder * 0.86),
          sx - nx * rShoulder,
          sy - ny * rShoulder,
        );
        ctx.closePath();
      };
      traceArmPath();
      ctx.fill();

      // Signature unique marking from user's real Ragdoll photo: adorable warm taupe-brown oval patch on viewer's RIGHT front forearm!
      if (!isSmear && side === 'right' && len > 26) {
        ctx.save();
        traceArmPath();
        ctx.clip();
        const spotX = sx + ux * (len * 0.64) + nx * 2.0;
        const spotY = sy + uy * (len * 0.64) + ny * 2.0;
        const armAngle = Math.atan2(dy, dx);
        ctx.fillStyle = 'rgba(134, 118, 102, 0.84)';
        ctx.shadowColor = 'rgba(134, 118, 102, 0.45)';
        ctx.shadowBlur = 0; /* perf: no per-frame blur */
        ctx.beginPath();
        ctx.ellipse(spotX, spotY, Math.min(13.5, len * 0.16), 8.2, armAngle, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Soft subtle contact shadow ONLY under the plump round white mitten paw ball
      ctx.save();
      if (!isSmear && !this.chromaKeyBg) {
        ctx.shadowColor = 'rgba(46, 38, 30, 0.22)';
        ctx.shadowBlur = 0; /* perf: no per-frame blur */
        ctx.shadowOffsetY = 1.5;
      }
      ctx.fillStyle = '#fcfaf4';
      ctx.beginPath();
      ctx.ellipse(px, py, pawRx, pawRy, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (!isSmear) {
        // Refined warm-taupe arm side strokes that fade gently in ONLY near lower torso/forearm (exact de Casteljau curve!)
        ctx.lineWidth = 1.65;
        ctx.lineCap = 'round';
        const startFrac = withCrease ? 0.22 : 0.18;
        for (const sgn of [-1, 1]) {
          const p0x = sx + nx * sgn * rShoulder;
          const p0y = sy + ny * sgn * rShoulder;
          const p1x = midX + nx * sgn * (rShoulder * 0.86);
          const p1y = midY + ny * sgn * (rShoulder * 0.86);
          const p2x = wx + nx * sgn * rWrist;
          const p2y = wy + ny * sgn * rWrist;

          const q0x = p0x + (p1x - p0x) * startFrac;
          const q0y = p0y + (p1y - p0y) * startFrac;
          const q1x = p1x + (p2x - p1x) * startFrac;
          const q1y = p1y + (p2y - p1y) * startFrac;
          const esx = q0x + (q1x - q0x) * startFrac;
          const esy = q0y + (q1y - q0y) * startFrac;

          const edgeGrad = ctx.createLinearGradient(esx, esy, p2x, p2y);
          edgeGrad.addColorStop(0.0, 'rgba(93, 81, 72, 0.0)');
          edgeGrad.addColorStop(0.28, 'rgba(93, 81, 72, 0.74)');
          edgeGrad.addColorStop(1.0, 'rgba(93, 81, 72, 0.90)');

          ctx.strokeStyle = edgeGrad;
          ctx.beginPath();
          ctx.moveTo(esx, esy);
          ctx.quadraticCurveTo(q1x, q1y, p2x, p2y);
          ctx.stroke();
        }

        // Crisp rounded mitten paw outline arc so the white paw reads clearly against white keyboard keys!
        const pawAng = Math.atan2(dy, dx);
        ctx.strokeStyle = 'rgba(93, 81, 72, 0.92)';
        ctx.beginPath();
        ctx.ellipse(px, py, pawRx, pawRy, 0, pawAng - Math.PI * 0.62, pawAng + Math.PI * 0.62);
        ctx.stroke();
      }

      ctx.restore();
      return;
    }

    if (isSmear) {
      const smearGrad = ctx.createLinearGradient(sx, sy, px, py);
      smearGrad.addColorStop(0.0, 'rgba(20, 19, 20, 0.0)');
      smearGrad.addColorStop(0.40, 'rgba(20, 19, 20, 0.0)');
      smearGrad.addColorStop(0.72, 'rgba(20, 19, 20, 0.65)');
      smearGrad.addColorStop(1.0, 'rgba(20, 19, 20, 1.0)');
      ctx.fillStyle = smearGrad;
    } else {
      ctx.fillStyle = '#141314';
    }

    // Arm silhouette tapering gently from shoulder to wrist
    ctx.beginPath();
    ctx.moveTo(sx + nx * rShoulder, sy + ny * rShoulder);
    ctx.quadraticCurveTo(
      midX + nx * (rShoulder * 0.86),
      midY + ny * (rShoulder * 0.86),
      wx + nx * rWrist,
      wy + ny * rWrist,
    );
    ctx.lineTo(wx - nx * rWrist, wy - ny * rWrist);
    ctx.quadraticCurveTo(
      midX - nx * (rShoulder * 0.86),
      midY - ny * (rShoulder * 0.86),
      sx - nx * rShoulder,
      sy - ny * rShoulder,
    );
    ctx.closePath();
    ctx.fill();

    // Seamless shoulder merge (not needed on smears)
    if (!isSmear) {
      ctx.beginPath();
      ctx.arc(sx, sy, rShoulder, 0, Math.PI * 2);
      ctx.fill();
    }

    // Plump, soft rounded black velvet paw ball pressing firmly onto the key!
    ctx.fillStyle = '#141314';
    ctx.beginPath();
    ctx.ellipse(px, py, pawRx, pawRy, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur =0; /* perf: no per-frame blur */

    // Clean crisp subtle light-grey side separation lines ONLY where the arm crosses the black body (exact 2.2s / 8.3s / 13.2s!)
    if (!isSmear && withCrease && len > 28) {
      const startFrac = 0.18;
      const endFrac = 0.72;
      for (const sgn of [-1, 1]) {
        const csx = sx + ux * (len * startFrac) + nx * sgn * (rShoulder * 0.86);
        const csy = sy + uy * (len * startFrac) + ny * sgn * (rShoulder * 0.86);
        const cex = sx + ux * (len * endFrac) + nx * sgn * (rWrist * 1.02);
        const cey = sy + uy * (len * endFrac) + ny * sgn * (rWrist * 1.02);

        const creaseGrad = ctx.createLinearGradient(csx, csy, cex, cey);
        creaseGrad.addColorStop(0.0, 'rgba(216, 218, 222, 0.0)');
        creaseGrad.addColorStop(0.22, 'rgba(216, 218, 222, 0.65)');
        creaseGrad.addColorStop(0.84, 'rgba(216, 218, 222, 0.56)');
        creaseGrad.addColorStop(1.0, 'rgba(216, 218, 222, 0.0)');

        ctx.strokeStyle = creaseGrad;
        ctx.lineWidth = 1.3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(csx, csy);
        ctx.lineTo(cex, cey);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  /**
   * Real 2-segment articulated bent kitten arm (shoulder -> elbow -> curled plump paw on chest!)
   * Matches original video 8.3s (left paw), 10.6s (both paws), 23.2s, 26.2s!
   */
  private drawBentCurledArm(ctx: CanvasRenderingContext2D, paw: PawState, breath: number, alpha: number): void {
    const sh = this.getLiveShoulder(paw, breath);
    const cp = this.getLiveCurledPawPos(paw, breath);
    const sign = paw.side === 'left' ? -1 : 1;
    // Natural elbow bends slightly outward & down below shoulder before forearm curves inward-up!
    const elbowX = sh.x + sign * 8;
    const elbowY = cp.y + 8;

    if (this.customSkin) {
      this.drawCustomBentArm(ctx, this.customSkin, paw, breath, alpha);
      return;
    }

    const isRagdoll = this.catBreed === 'ragdoll';
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Continuous bent velvety arm + plump curled paw
    ctx.strokeStyle = isRagdoll ? '#f6f2ea' : '#141314';
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(sh.x, sh.y);
    ctx.quadraticCurveTo(elbowX, elbowY, cp.x, cp.y);
    ctx.stroke();

    // Signature warm taupe-brown patch on viewer's RIGHT curled forearm too!
    if (isRagdoll && paw.side === 'right') {
      ctx.save();
      ctx.fillStyle = 'rgba(134, 118, 102, 0.78)';
      ctx.beginPath();
      ctx.ellipse((elbowX + cp.x) * 0.5 + 2, (elbowY + cp.y) * 0.5 + 1, 7.5, 5.2, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = isRagdoll ? '#fcfaf4' : '#141314';
    ctx.beginPath();
    ctx.ellipse(cp.x, cp.y, 12.5, 11.0, sign * 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Clear crisp contour along the bent curled forearm & kitten paw
    const grad = ctx.createLinearGradient(elbowX, elbowY - 12, cp.x, cp.y + 12);
    if (isRagdoll) {
      grad.addColorStop(0.0, 'rgba(93, 81, 72, 0.0)');
      grad.addColorStop(0.28, 'rgba(93, 81, 72, 0.68)');
      grad.addColorStop(0.86, 'rgba(93, 81, 72, 0.78)');
      grad.addColorStop(1.0, 'rgba(93, 81, 72, 0.35)');
    } else {
      grad.addColorStop(0.0, 'rgba(214, 216, 220, 0.0)');
      grad.addColorStop(0.30, 'rgba(214, 216, 220, 0.65)');
      grad.addColorStop(0.85, 'rgba(220, 222, 226, 0.72)');
      grad.addColorStop(1.0, 'rgba(220, 222, 226, 0.25)');
    }

    ctx.strokeStyle = grad;
    ctx.lineWidth = isRagdoll ? 1.65 : 1.4;
    ctx.beginPath();
    ctx.moveTo(elbowX + sign * 8, elbowY - 16);
    ctx.quadraticCurveTo(elbowX + sign * 4, elbowY + 12, cp.x + sign * 2, cp.y + 10);
    ctx.quadraticCurveTo(cp.x - sign * 11, cp.y + 8, cp.x - sign * 12, cp.y - 4);
    ctx.stroke();

    ctx.restore();
  }

  private drawPaw(ctx: CanvasRenderingContext2D, paw: PawState, breath: number): void {
    // 1) Seated idle vertical front legs (EXACT 4 clean lines of ORIG 0.3s!) OR planted diagonal supporting leg (ORIG 2.2s!)
    if (paw.idleWeight > 0.05) {
      ctx.save();
      ctx.globalAlpha = paw.idleWeight;

      if (paw.side === 'right' && this.leftPaw.mode === 'mouse') {
        const sh = this.getLiveShoulder(paw, breath);
        const baseSp = this.spinePoint(1.0, breath);
        this.drawPlumpCatArm(ctx, 'right', sh.x, sh.y + 4, baseSp.x + 30, baseSp.y - 2, 0, true);
      } else {
        // Exact 4-line seated leg silhouette from ORIG 0.3s (outer curved leg line + crisp inner center-gap line!)
        const topSp = this.spinePoint(0.66, breath);
        const midSp = this.spinePoint(0.84, breath);
        const botSp = this.spinePoint(1.0, breath);
        const sign = paw.side === 'left' ? -1 : 1;

        const outerTopX = topSp.x + sign * 41;
        const outerBotX = botSp.x + sign * 35;
        const innerTopX = topSp.x + sign * 6.5;
        const innerBotX = botSp.x + sign * 9.5;

        if (this.customSkin) {
          this.drawCustomIdleLegDetails(ctx, this.customSkin, paw, topSp, midSp, botSp, sign, outerTopX, outerBotX, innerTopX, innerBotX);
        } else {
          // Signature warm taupe-brown oval leg patch on viewer's RIGHT seated front leg (1:1 match to user's real Ragdoll!)
          const isRagdoll = this.catBreed === 'ragdoll';
          if (isRagdoll && paw.side === 'right') {
            ctx.save();
            ctx.fillStyle = 'rgba(134, 118, 102, 0.80)';
            ctx.shadowColor = 'rgba(134, 118, 102, 0.40)';
            ctx.shadowBlur = 0; /* perf: no per-frame blur */
            ctx.beginPath();
            ctx.ellipse(midSp.x + 21, midSp.y + 12, 9.5, 13.5, 0.22, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Crisp subtle outer leg curve & inner leg-gap line (4 total lines across both legs — exact ORIG 0.3s!)
          const lineGrad = ctx.createLinearGradient(topSp.x, topSp.y, botSp.x, botSp.y);
          if (isRagdoll) {
            lineGrad.addColorStop(0.0, 'rgba(93, 81, 72, 0.0)');
            lineGrad.addColorStop(0.18, 'rgba(93, 81, 72, 0.62)');
            lineGrad.addColorStop(0.92, 'rgba(93, 81, 72, 0.68)');
            lineGrad.addColorStop(1.0, 'rgba(93, 81, 72, 0.28)');
          } else {
            lineGrad.addColorStop(0.0, 'rgba(210, 212, 216, 0.0)');
            lineGrad.addColorStop(0.18, 'rgba(210, 212, 216, 0.64)');
            lineGrad.addColorStop(0.92, 'rgba(210, 212, 216, 0.62)');
            lineGrad.addColorStop(1.0, 'rgba(210, 212, 216, 0.25)');
          }

          ctx.strokeStyle = lineGrad;
          ctx.lineWidth = isRagdoll ? 1.55 : 1.4;
          ctx.lineCap = 'round';

          // Outer front-leg separation line (gently curves inward toward paw!)
          ctx.beginPath();
          ctx.moveTo(outerTopX, topSp.y);
          ctx.quadraticCurveTo(midSp.x + sign * 41, midSp.y, outerBotX, botSp.y - 1);
          ctx.stroke();

          // Inner front-leg gap line (tapers slightly outward toward paws, exact inverted narrow V from ORIG 0.3s!)
          ctx.beginPath();
          ctx.moveTo(innerTopX, topSp.y + 10);
          ctx.lineTo(innerBotX, botSp.y - 1);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 2) Continuous bent articulated curled chest arm (8.3s / 10.6s / 23.2s / 26.2s!)
    if (paw.curlWeight > 0.05) {
      this.drawBentCurledArm(ctx, paw, breath, paw.curlWeight);
    }

    // 3) Plump velvety poking / mouse-holding cat arm!
    const activeArmWeight = Math.max(0, 1 - paw.idleWeight - paw.curlWeight);
    if (activeArmWeight > 0.05) {
      const sh = this.getLiveShoulder(paw, breath);
      const px = paw.pos.x;
      const mouseClickDrop =
        paw.mode === 'mouse'
          ? Math.max(this.scene2d.mouseLeftPress, this.scene2d.mouseRightPress, this.scene2d.mouseMiddlePress) * 1.8
          : 0;
      const py = paw.pos.y + mouseClickDrop;

      ctx.save();
      ctx.globalAlpha = Math.min(1, activeArmWeight * 1.2);

      if (paw.mode !== 'idle' && paw.mode !== 'curled') {
        for (const sm of paw.smears) {
          ctx.save();
          const smearMult = this.customSkin || this.catBreed === 'ragdoll' ? 0.58 : 1.0;
          ctx.globalAlpha = Math.max(0, sm.alpha * activeArmWeight * smearMult);
          this.drawPlumpCatArm(ctx, paw.side, sm.sx, sm.sy, sm.px, sm.py, 0, false, true);
          ctx.restore();
        }
      }

      // Edge-peek paws are drawn flush in screen-border space by drawScreenEdgePeekPaws() (never overlapping eyes/whiskers!)
      if (paw.mode !== 'peek') {
        // Keep mouse-reaching arm pure velvet black in open air (ORIG 2.2s); show subtle separation lines when poking across black torso!
        this.drawPlumpCatArm(
          ctx,
          paw.side,
          sh.x,
          sh.y,
          px,
          py,
          paw.mode === 'privacy' ? 0.24 : paw.impactSquash,
          paw.mode !== 'mouse',
          false,
        );
        if (paw.mode === 'privacy') {
          this.drawPrivacyPawCap(ctx, paw, px, py);
        }
      }
      ctx.restore();
    }
  }

  /** Crisp plush paw dome + cute curved toe-clefts when covering eyes in Privacy Mode (high contrast on both Black & Light coats!). */
  private drawPrivacyPawCap(ctx: CanvasRenderingContext2D, paw: PawState, px: number, py: number): void {
    const sign = paw.side === 'left' ? -1 : 1;
    const isRagdoll = this.catBreed === 'ragdoll';
    const fill = this.customSkin ? this.customSkin.pawColor : isRagdoll ? '#fcfaf4' : '#141314';
    const isDarkPaw =
      !isRagdoll &&
      (!this.customSkin ||
        (fill.startsWith('#') &&
          fill.length === 7 &&
          parseInt(fill.slice(1, 3), 16) * 0.299 +
            parseInt(fill.slice(3, 5), 16) * 0.587 +
            parseInt(fill.slice(5, 7), 16) * 0.114 <
            115));
    const contourCol = isDarkPaw
      ? this.customSkin?.armCreaseColor || 'rgba(218, 222, 232, 0.58)'
      : this.customSkin
        ? this.customSkin.pawOutlineColor || this.customSkin.outlineColor || 'rgba(80, 68, 60, 0.72)'
        : 'rgba(93, 81, 72, 0.78)';

    ctx.save();
    ctx.translate(px, py);
    // Tilt paws slightly inward toward the bridge of the nose like a shy kitten cupping its eyes!
    ctx.rotate(-sign * 0.18);

    const rx = 18.2;
    const ry = 15.2;
    ctx.fillStyle = isDarkPaw && !this.customSkin ? '#1c1c21' : fill;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft crisp top/side paw silhouette arc so the paws clearly stand out even over dark fur
    ctx.strokeStyle = contourCol;
    ctx.lineWidth = isDarkPaw ? 1.65 : 1.65;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, -Math.PI * 1.02, Math.PI * 0.02);
    ctx.stroke();

    // Two adorable curved toe-cleft lines near the top edge of the cupping paw
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-5.2, -ry + 1.2);
    ctx.lineTo(-4.2, -ry + 6.4);
    ctx.moveTo(5.2, -ry + 1.2);
    ctx.lineTo(4.2, -ry + 6.4);
    ctx.stroke();
    ctx.restore();
  }

  /** Renders two chubby 2D paws wrapped flush around the vertical screen border above & below the peeking cat head! */
  private drawScreenEdgePeekPaws(ctx: CanvasRenderingContext2D, peekP: number): void {
    const { offsetX, offsetY, uniformScale } = this.getViewportTransform();
    const s = Math.max(0.001, uniformScale);
    const leftEdge = -offsetX / s;
    const rightEdge = (this.canvas.width - offsetX) / s;
    const topEdge = -offsetY / s;
    const bottomEdge = (this.canvas.height - offsetY) / s;
    const midY = (topEdge + bottomEdge) * 0.5;

    const isLeft = this.brain.peekVisualEdge === 'left';
    const dir = isLeft ? 1 : -1;
    const edgeX = isLeft ? leftEdge : rightEdge;
    const alpha = Math.max(0, Math.min(1, (peekP - 0.22) / 0.38));
    const slide = (1 - Math.min(1, peekP)) * 22;

    const isRagdoll = this.catBreed === 'ragdoll';
    const fill = this.customSkin ? this.customSkin.pawColor : isRagdoll ? '#f9f6ef' : '#08080a';
    const isDarkPaw =
      !isRagdoll &&
      (!this.customSkin ||
        (fill.startsWith('#') &&
          fill.length === 7 &&
          parseInt(fill.slice(1, 3), 16) * 0.299 +
            parseInt(fill.slice(3, 5), 16) * 0.587 +
            parseInt(fill.slice(5, 7), 16) * 0.114 <
            115));
    const stroke = isDarkPaw
      ? this.customSkin?.armCreaseColor || 'rgba(215, 218, 226, 0.36)'
      : this.customSkin
        ? this.customSkin.pawOutlineColor || this.customSkin.outlineColor || 'rgba(72, 62, 56, 0.55)'
        : 'rgba(93, 81, 72, 0.65)';
    const toeInk = isDarkPaw
      ? this.customSkin?.armCreaseColor || 'rgba(220, 224, 232, 0.38)'
      : this.customSkin
        ? this.customSkin.pawOutlineColor || this.customSkin.outlineColor || 'rgba(92, 80, 70, 0.50)'
        : 'rgba(110, 96, 86, 0.50)';

    ctx.save();
    ctx.globalAlpha = alpha;
    for (const side of [-1, 1] as const) {
      const bob = Math.sin(this.elapsed * 2.4 + (side < 0 ? 0 : Math.PI)) * 1.1;
      const py = midY + (side < 0 ? -53 : 63) + bob;
      const anchorX = edgeX - dir * slide;

      ctx.save();
      ctx.translate(anchorX, py);
      ctx.scale(dir, 1);

      // Rounded paw wrapping flush around the vertical edge (x = -18 behind edge -> x = +17.5 gripping inward!)
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.moveTo(-18, -11.5);
      ctx.lineTo(5.5, -11.5);
      ctx.bezierCurveTo(14.5, -11.5, 17.5, -5.5, 17.5, 0);
      ctx.bezierCurveTo(17.5, 5.5, 14.5, 11.5, 5.5, 11.5);
      ctx.lineTo(-18, 11.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Two cute inward-facing toe cleft lines gripping the edge
      ctx.strokeStyle = toeInk;
      ctx.lineWidth = 1.3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(15.6, -4.2);
      ctx.lineTo(10.6, -3.5);
      ctx.moveTo(15.6, 4.2);
      ctx.lineTo(10.6, 3.5);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawCustomCatBody(
    ctx: CanvasRenderingContext2D,
    s: ResolvedSkin,
    breath: number,
    purrShift: number,
  ): void {
    const leftPts: Vec2[] = [];
    const rightPts: Vec2[] = [];
    const scruffSlim = Math.min(1, this.brain.scruffAmount) * 0.14;
    const bellySwell = 1 + this.typingHunch * 0.04 + this.brain.sleepAmount * 0.085 - scruffSlim;
    const headCenter = this.spinePoint(0.24, breath);
    const hcx = headCenter.x + purrShift;
    const hcy = headCenter.y;

    const contour = s.contour;
    const hwScale = contour.headWidth;
    const jawSq = contour.jawSquareness;
    const chubby = contour.bodyChubbiness;
    const isFox = contour.faceShape === 'fox';
    const isOval = contour.faceShape === 'oval';

    for (const slice of BODY_SLICES) {
      const sp = this.spinePoint(slice.t, breath);
      let mult = 1.0;
      if (slice.t <= 0.14) {
        // Forehead / temples (keep slightly narrower than cheeks so square face has soft rounded top corners, not horns)
        mult = hwScale * (1 + jawSq * 0.08) * (isOval ? 0.94 : 1.0);
      } else if (slice.t <= 0.24) {
        // Eye line
        mult = hwScale * (1 + jawSq * 0.10) * (isOval ? 0.96 : 1.0);
      } else if (slice.t <= 0.33) {
        // Cheeks / jaw (widest & flattest on square Tibetan fox face)
        mult = hwScale * (1 + jawSq * 0.11) * (isFox ? 0.88 : 1.0);
      } else if (slice.t <= 0.40) {
        // Neck transition
        mult = (hwScale * 0.48 + chubby * 0.52) * (1 + jawSq * 0.08) * (isFox ? 0.90 : 1.0);
      } else {
        mult = chubby * (slice.t > 0.45 ? bellySwell : 1);
      }
      const hw = slice.hw * mult;

      if (slice.t <= 0.38) {
        const tiltW = slice.t <= 0.30 ? 1.0 : (0.42 - slice.t) / 0.12;
        const ang = this.headTilt * tiltW;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const relY = sp.y - hcy;
        const lx0 = sp.x + purrShift - hw - hcx;
        const rx0 = sp.x + purrShift + hw - hcx;
        leftPts.push({ x: hcx + lx0 * cosA - relY * sinA, y: hcy + lx0 * sinA + relY * cosA });
        rightPts.push({ x: hcx + rx0 * cosA - relY * sinA, y: hcy + rx0 * sinA + relY * cosA });
      } else {
        leftPts.push({ x: sp.x + purrShift - hw, y: sp.y });
        rightPts.push({ x: sp.x + purrShift + hw, y: sp.y });
      }
    }

    const crownRelY =
      this.spinePoint(0.11, breath).y - hcy - jawSq * 1.5 - (isOval ? 6.0 : 0);
    const crownPt = {
      x: hcx - crownRelY * Math.sin(this.headTilt),
      y: hcy + crownRelY * Math.cos(this.headTilt),
    };
    const basePt = this.spinePoint(1.0, breath);

    ctx.save();
    if (!this.chromaKeyBg) {
      ctx.shadowColor = s.isDarkBase ? 'rgba(18, 17, 18, 0.42)' : 'rgba(30, 32, 42, 0.22)';
      ctx.shadowBlur = 0; /* perf: no per-frame blur */
      if (!s.isDarkBase) ctx.shadowOffsetY = 2;
    }

    // 1) Grounded hind paws always rendered in seated posture (dangle gently when scruffed!)
    ctx.fillStyle = s.pawColor;
    ctx.strokeStyle = s.pawOutlineColor || s.outlineColor || 'transparent';
    ctx.lineWidth = 1.85;
    const scruffFootDrop = Math.min(1, this.brain.scruffAmount) * 12.0;
    const scruffFootSway = Math.min(1, this.brain.scruffAmount) * this.brain.scruffSwing * 14;
    const scruffFootRot = Math.min(1, this.brain.scruffAmount) * this.brain.scruffSwing * 0.24;
    const scruffFootScaleX = 1 - Math.min(1, this.brain.scruffAmount) * 0.14;
    const scruffFootScaleY = 1 + Math.min(1, this.brain.scruffAmount) * 0.24;
    for (const [fx, fy, rx, ry] of [
      [basePt.x - 42 + scruffFootSway, basePt.y - 3 + scruffFootDrop, 14.5 * scruffFootScaleX, 11.5 * scruffFootScaleY],
      [basePt.x + 32 + scruffFootSway, basePt.y - 1 + scruffFootDrop, 15.0 * scruffFootScaleX, 11.5 * scruffFootScaleY],
    ]) {
      ctx.beginPath();
      ctx.ellipse(fx, fy, rx, ry, scruffFootRot, 0, Math.PI * 2);
      ctx.fill();
      if (s.pawOutlineColor || s.outlineColor) {
        ctx.save();
        ctx.shadowBlur =0; /* perf: no per-frame blur */
        ctx.shadowOffsetY = 0;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2) Unified flexible body path (supports round, square Tibetan fox, wide tiger, fox & oval silhouettes)
    const traceBodyPath = () => {
      ctx.beginPath();
      const crownCos = Math.cos(this.headTilt);
      const crownSin = Math.sin(this.headTilt);
      const shoulderInset = 14 * (1 - jawSq * 0.35);
      const shoulderLift = 6 * (1 - jawSq * 0.30) + (isOval ? 3 : 0);
      const crownArch = -2 + jawSq * 1.4 - (isOval ? 4 : 0);
      ctx.moveTo(
        leftPts[0].x + shoulderInset * crownCos + shoulderLift * crownSin,
        leftPts[0].y + shoulderInset * crownSin - shoulderLift * crownCos,
      );
      ctx.quadraticCurveTo(
        crownPt.x,
        crownPt.y + crownArch,
        rightPts[0].x - shoulderInset * crownCos + shoulderLift * crownSin,
        rightPts[0].y - shoulderInset * crownSin - shoulderLift * crownCos,
      );
      ctx.lineTo(rightPts[0].x, rightPts[0].y);
      for (let i = 0; i < rightPts.length - 1; i++) {
        const p0 = rightPts[i];
        const p1 = rightPts[i + 1];
        if (jawSq > 0.35 && i <= 2) {
          // Crisp straighter box-cheek side for square face (e.g. Tibetan fox)
          const k = 0.5 + jawSq * 0.36;
          ctx.quadraticCurveTo(p0.x, p0.y, p0.x + (p1.x - p0.x) * k, p0.y + (p1.y - p0.y) * k);
        } else {
          ctx.quadraticCurveTo(p0.x, p0.y, (p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5);
        }
      }
      ctx.lineTo(rightPts[rightPts.length - 1].x, rightPts[rightPts.length - 1].y);
      ctx.quadraticCurveTo(basePt.x + purrShift, basePt.y + 6, leftPts[leftPts.length - 1].x, leftPts[leftPts.length - 1].y);
      for (let i = leftPts.length - 1; i > 0; i--) {
        const p0 = leftPts[i];
        const p1 = leftPts[i - 1];
        if (jawSq > 0.35 && i <= 3) {
          const k = 0.5 + jawSq * 0.36;
          ctx.quadraticCurveTo(p0.x, p0.y, p0.x + (p1.x - p0.x) * k, p0.y + (p1.y - p0.y) * k);
        } else {
          ctx.quadraticCurveTo(p0.x, p0.y, (p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5);
        }
      }
      ctx.lineTo(leftPts[0].x, leftPts[0].y);
      ctx.closePath();
    };

    traceBodyPath();
    const furGrad = ctx.createRadialGradient(hcx, hcy + 65, 18, basePt.x, basePt.y - 60, 150);
    furGrad.addColorStop(0.0, s.furColor);
    furGrad.addColorStop(1.0, s.furSecondaryColor);
    ctx.fillStyle = furGrad;
    ctx.fill();

    // 3) Clipped coat pattern markings & custom spots
    ctx.save();
    ctx.shadowBlur =0; /* perf: no per-frame blur */
    ctx.shadowOffsetY = 0;
    ctx.clip();

    // Compute live torso spine angle so chest/belly bibs, flanks, stripes, and spots tilt seamlessly
    // with the leaning body instead of staying rigidly vertical (#121).
    const upperTorso = this.spinePoint(0.50, breath);
    const lowerTorso = this.spinePoint(0.92, breath);
    const torsoTilt = Math.atan2(upperTorso.x - lowerTorso.x, Math.max(1, lowerTorso.y - upperTorso.y));
    const midTorso = this.spinePoint(0.70, breath);
    const bibSp = this.spinePoint(0.74, breath);

    if (s.flankColor) {
      for (const sgn of [-1, 1]) {
        ctx.save();
        ctx.globalAlpha = 0.62;
        ctx.fillStyle = s.flankColor;
        ctx.shadowColor = s.flankColor;
        ctx.shadowBlur = 0; /* perf: no per-frame blur */
        ctx.beginPath();
        ctx.ellipse(midTorso.x + purrShift + sgn * 62, midTorso.y + 6, 48, 82, sgn * -0.14 + torsoTilt, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    if (s.bellyBibColor) {
      ctx.fillStyle = s.bellyBibColor;
      ctx.beginPath();
      ctx.ellipse(bibSp.x + purrShift, bibSp.y, 36, 62, torsoTilt, 0, Math.PI * 2);
      ctx.fill();
    }

    if (s.pattern === 'tabby' && s.stripeColor) {
      ctx.save();
      ctx.translate(midTorso.x + purrShift, midTorso.y);
      ctx.rotate(torsoTilt);
      ctx.strokeStyle = s.stripeColor;
      ctx.lineCap = 'round';
      ctx.lineWidth = 4.6;
      ctx.globalAlpha = 0.65;
      for (const sgn of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const ty = -26 + i * 20;
          ctx.beginPath();
          ctx.moveTo(sgn * 74, ty);
          ctx.quadraticCurveTo(sgn * 56, ty + 3, sgn * 42, ty + 7);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    if (s.pattern === 'calico') {
      const orangePatch = s.maskColor || '#ea9446';
      const darkPatch = s.calicoPatchColor || '#3c3634';
      ctx.save();
      ctx.shadowBlur = 0; /* perf: no per-frame blur */
      ctx.shadowColor = orangePatch;
      ctx.fillStyle = orangePatch;
      ctx.beginPath();
      ctx.ellipse(midTorso.x + purrShift - 54, midTorso.y + 10, 38, 52, -0.2 + torsoTilt, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowColor = darkPatch;
      ctx.fillStyle = darkPatch;
      ctx.beginPath();
      ctx.ellipse(midTorso.x + purrShift + 56, midTorso.y - 4, 36, 56, 0.18 + torsoTilt, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Body custom spots (follow torso tilt cleanly)
    for (const spot of s.spots) {
      if (spot.part !== 'body') continue;
      ctx.save();
      ctx.translate(midTorso.x + purrShift, midTorso.y);
      ctx.rotate(torsoTilt);
      ctx.globalAlpha = spot.opacity ?? 0.85;
      ctx.fillStyle = spot.color;
      ctx.beginPath();
      ctx.ellipse(
        spot.x * 65,
        spot.y * 65,
        Math.max(2, spot.rx),
        Math.max(2, spot.ry),
        spot.rotation || 0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }

    // Head-space patterns (rotate seamlessly with headTilt!)
    ctx.save();
    ctx.translate(hcx, hcy);
    ctx.rotate(this.headTilt);
    const maskShift = this.faceTurnX * 0.72;

    if (s.pattern === 'bicolor' && s.maskColor) {
      ctx.save();
      ctx.fillStyle = s.maskColor;
      ctx.shadowColor = s.maskColor;
      ctx.shadowBlur = 0; /* perf: no per-frame blur */
      ctx.beginPath();
      ctx.moveTo(-74, -44);
      ctx.lineTo(74, -44);
      ctx.lineTo(70, 20);
      ctx.quadraticCurveTo(maskShift + 42, 18, maskShift + 26, 9);
      ctx.quadraticCurveTo(maskShift + 17, 0, maskShift + 13.5, -13);
      ctx.quadraticCurveTo(maskShift + 7, -21.5, maskShift, -22.5);
      ctx.quadraticCurveTo(maskShift - 7, -21.5, maskShift - 13.5, -13);
      ctx.quadraticCurveTo(maskShift - 17, 0, maskShift - 26, 9);
      ctx.quadraticCurveTo(maskShift - 42, 18, -70, 20);
      ctx.closePath();
      ctx.fill();
      if (s.foreheadBridgeColor) {
        ctx.fillStyle = s.foreheadBridgeColor;
        ctx.shadowBlur = 0; /* perf: no per-frame blur */
        ctx.beginPath();
        ctx.ellipse(maskShift, -32, 18, 9, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (s.pattern === 'tuxedo' && s.bellyBibColor) {
      ctx.fillStyle = s.bellyBibColor;
      ctx.beginPath();
      ctx.ellipse(maskShift, 22, 26, 15, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (s.pattern === 'siamese' && s.maskColor) {
      ctx.save();
      ctx.fillStyle = s.maskColor;
      ctx.shadowColor = s.maskColor;
      ctx.shadowBlur = 0; /* perf: no per-frame blur */
      ctx.beginPath();
      ctx.ellipse(maskShift, 3, 42, 27, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (s.pattern === 'calico') {
      const orangePatch = s.maskColor || '#ea9446';
      const darkPatch = s.calicoPatchColor || '#3c3634';
      ctx.save();
      ctx.shadowBlur = 0; /* perf: no per-frame blur */
      ctx.fillStyle = orangePatch;
      ctx.shadowColor = orangePatch;
      ctx.beginPath();
      ctx.ellipse(-34 + maskShift * 0.4, -18, 34, 28, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = darkPatch;
      ctx.shadowColor = darkPatch;
      ctx.beginPath();
      ctx.ellipse(36 + maskShift * 0.4, -16, 32, 26, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (s.pattern === 'tabby' && s.stripeColor) {
      // Iconic tabby forehead "M" & cheek stripes!
      ctx.strokeStyle = s.stripeColor;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = 0.78;
      // Center M stripes on forehead
      ctx.beginPath();
      ctx.moveTo(maskShift - 11, -30);
      ctx.lineTo(maskShift - 8, -19);
      ctx.moveTo(maskShift, -32);
      ctx.lineTo(maskShift, -18);
      ctx.moveTo(maskShift + 11, -30);
      ctx.lineTo(maskShift + 8, -19);
      ctx.stroke();
      // Cheek tiger stripes
      ctx.lineWidth = 2.8;
      for (const sgn of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(sgn * 58, 6);
        ctx.lineTo(sgn * 42, 9);
        ctx.moveTo(sgn * 56, 14);
        ctx.lineTo(sgn * 41, 16);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Head custom spots
    for (const spot of s.spots) {
      if (spot.part !== 'head') continue;
      ctx.save();
      ctx.globalAlpha = spot.opacity ?? 0.85;
      ctx.fillStyle = spot.color;
      ctx.beginPath();
      ctx.ellipse(
        maskShift + spot.x * 52,
        spot.y * 36,
        Math.max(2, spot.rx),
        Math.max(2, spot.ry),
        spot.rotation || 0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }

    ctx.restore(); // end head-space patterns
    ctx.restore(); // end body clip

    if (s.outlineColor) {
      ctx.save();
      ctx.shadowBlur =0; /* perf: no per-frame blur */
      ctx.shadowOffsetY = 0;
      traceBodyPath();
      ctx.strokeStyle = s.outlineColor;
      ctx.lineWidth = 1.8;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // 4) Ears, face features & eyes in head-space
    ctx.save();
    ctx.translate(hcx, hcy);
    ctx.rotate(this.headTilt);

    const nowEar = this.clock.now();
    const earAct = this.brain.idleAct;
    const earActU = earAct && earAct.kind === 'ear' ? Math.max(0, Math.min(1, (nowEar - earAct.t0) / earAct.dur)) : 0;
    const lFlick = earAct && earAct.kind === 'ear' && earAct.side === -1 ? Math.sin(earActU * Math.PI * 3) * 0.24 * (1 - earActU) : 0;
    const rFlick = earAct && earAct.kind === 'ear' && earAct.side === 1 ? Math.sin(earActU * Math.PI * 3) * 0.24 * (1 - earActU) : 0;
    const lTwitch = Math.sin(this.earTwitchLeft * Math.PI) * 0.12 + lFlick + this.brain.groomEarPressLeft * 0.44;
    const rTwitch = Math.sin(this.earTwitchRight * Math.PI) * 0.12 + rFlick + this.brain.groomEarPressRight * 0.44;
    const earPerk = this.earPerkSpring.x;
    const airplaneDrop = Math.max(0, -earPerk) * 11;
    const airplaneSpread = Math.max(0, -earPerk) * 6;

    const earShape = contour.earShape;
    const earScale = contour.earScale;
    const earMountX =
      (33 * (0.45 + 0.55 * hwScale) +
        jawSq * 5.0 +
        (earShape === 'floppy' ? 6.5 : earShape === 'folded' ? 3.5 : 0)) *
      contour.earSpacing;
    const earMountY =
      -28 -
      jawSq * 2.5 -
      (isOval ? 3.5 : 0) +
      (earShape === 'floppy' ? 11.5 : earShape === 'folded' ? 5.5 : 0);

    const drawCustomEar = (sideSign: -1 | 1, twitch: number) => {
      ctx.save();
      ctx.translate(sideSign * (earMountX + airplaneSpread) + this.faceTurnX * 0.18, earMountY + airplaneDrop);
      const baseEarRot =
        earShape === 'wide' ? 0.28 : earShape === 'folded' ? 0.34 : earShape === 'floppy' ? 0.14 : 0.08;
      ctx.rotate(sideSign * (baseEarRot + contour.earTilt - earPerk + twitch));
      ctx.scale(earScale, earScale);

      const earPath = (strokeOnly = false) => {
        ctx.beginPath();
        if (earShape === 'round') {
          // Tiger / bear / panda rounded semicircular ear
          const r = 17.5;
          ctx.arc(sideSign * 1, -2, r, Math.PI * 0.92, Math.PI * 2.08);
          if (!strokeOnly) ctx.closePath();
        } else if (earShape === 'tall') {
          // Fox / bunny / corgi tall alert pointed ear
          ctx.moveTo(sideSign * 16, 18);
          ctx.bezierCurveTo(sideSign * 18, -12, sideSign * 11, -38, sideSign * 2, -37);
          ctx.bezierCurveTo(sideSign * -8, -34, sideSign * -15, -14, sideSign * -17, 10);
          if (!strokeOnly) ctx.closePath();
        } else if (earShape === 'small') {
          // Compact low-profile ear (Tibetan fox / sea otter)
          ctx.moveTo(sideSign * 14, 12);
          ctx.bezierCurveTo(sideSign * 14, -4, sideSign * 9, -15, sideSign * 2, -14);
          ctx.bezierCurveTo(sideSign * -6, -13, sideSign * -12, -3, sideSign * -14, 8);
          if (!strokeOnly) ctx.closePath();
        } else if (earShape === 'wide') {
          // Flared wide fennec / caracal ear
          ctx.moveTo(sideSign * 24, 20);
          ctx.bezierCurveTo(sideSign * 28, -8, sideSign * 20, -28, sideSign * 7, -27);
          ctx.bezierCurveTo(sideSign * -8, -23, sideSign * -18, -8, sideSign * -22, 10);
          if (!strokeOnly) ctx.closePath();
        } else if (earShape === 'folded') {
          // Scottish Fold cute downward-bent rounded ear cap
          ctx.moveTo(sideSign * -15, 7);
          ctx.bezierCurveTo(sideSign * -12, -8, sideSign * 2, -15, sideSign * 14, -6);
          ctx.bezierCurveTo(sideSign * 23, 1, sideSign * 24, 15, sideSign * 13, 19);
          ctx.bezierCurveTo(sideSign * 4, 21, sideSign * -7, 15, sideSign * -15, 7);
          if (!strokeOnly) ctx.closePath();
        } else if (earShape === 'floppy') {
          // Puppy / lop-bunny soft plush drooping side ear
          ctx.moveTo(sideSign * -10, -4);
          ctx.bezierCurveTo(sideSign * 2, -12, sideSign * 16, -6, sideSign * 20, 10);
          ctx.bezierCurveTo(sideSign * 25, 29, sideSign * 18, 46, sideSign * 7, 45);
          ctx.bezierCurveTo(sideSign * -5, 44, sideSign * -12, 26, sideSign * -11, 8);
          if (!strokeOnly) ctx.closePath();
        } else {
          ctx.moveTo(sideSign * 19, strokeOnly ? 17 : 20);
          ctx.bezierCurveTo(sideSign * 19, -8, sideSign * 12, -23, sideSign * 3, -21);
          ctx.bezierCurveTo(sideSign * -8, -18, sideSign * -16, -6, sideSign * (strokeOnly ? -19 : -21), strokeOnly ? 5 : 8);
          if (!strokeOnly) ctx.closePath();
        }
      };

      const baseEarCol =
        s.pattern === 'calico' && sideSign === -1
          ? s.maskColor || s.earOuterColor
          : s.earOuterColor;
      const earGrad = ctx.createLinearGradient(
        0,
        earShape === 'tall' ? -37 : earShape === 'floppy' ? -10 : -23,
        0,
        earShape === 'floppy' ? 46 : 18,
      );
      earGrad.addColorStop(0.0, s.earTipColor || baseEarCol);
      earGrad.addColorStop(1.0, baseEarCol);
      ctx.fillStyle = earGrad;
      earPath(false);
      ctx.fill();

      ctx.shadowBlur =0; /* perf: no per-frame blur */
      ctx.shadowOffsetY = 0;

      if (s.outlineColor) {
        ctx.strokeStyle = s.outlineColor;
        ctx.lineWidth = 1.85 / Math.max(0.7, earScale);
        ctx.lineCap = 'round';
        earPath(true);
        ctx.stroke();
      }

      if (earShape === 'folded') {
        // Subtle fold crease shadow so folded ear reads unmistakably as bent forward
        ctx.strokeStyle = s.outlineColor || 'rgba(0, 0, 0, 0.24)';
        ctx.lineWidth = 1.4 / Math.max(0.7, earScale);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sideSign * -8, 1);
        ctx.quadraticCurveTo(sideSign * 4, -3, sideSign * 14, 5);
        ctx.stroke();
      } else if (s.earInnerColor) {
        ctx.fillStyle = s.earInnerColor;
        ctx.beginPath();
        if (earShape === 'round') {
          ctx.arc(sideSign * 1, -1, 10.2, Math.PI * 0.95, Math.PI * 2.05);
        } else if (earShape === 'tall') {
          ctx.moveTo(sideSign * 9, 9);
          ctx.bezierCurveTo(sideSign * 10, -8, sideSign * 6, -24, sideSign * 1.5, -23);
          ctx.bezierCurveTo(sideSign * -4, -20, sideSign * -8, -6, sideSign * -9, 7);
        } else if (earShape === 'small') {
          ctx.moveTo(sideSign * 8, 6);
          ctx.bezierCurveTo(sideSign * 8, -2, sideSign * 5, -9, sideSign * 1, -8);
          ctx.bezierCurveTo(sideSign * -3, -7, sideSign * -7, -1, sideSign * -7, 5);
        } else if (earShape === 'floppy') {
          ctx.ellipse(sideSign * 4, 22, 6.2, 13.5, sideSign * -0.1, 0, Math.PI * 2);
        } else {
          ctx.moveTo(sideSign * 11, 10);
          ctx.bezierCurveTo(sideSign * 11, -3, sideSign * 7, -13, sideSign * 2, -11);
          ctx.bezierCurveTo(sideSign * -4, -9, sideSign * -9, -1, sideSign * -10, 8);
        }
        ctx.closePath();
        ctx.fill();
      }

      if (s.earTuftColor && earShape !== 'folded' && earShape !== 'floppy') {
        ctx.strokeStyle = s.earTuftColor;
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sideSign * -6, 6);
        ctx.quadraticCurveTo(sideSign * -1, 3, sideSign * 5, 6);
        ctx.moveTo(sideSign * -3, 10);
        ctx.quadraticCurveTo(sideSign * 2, 7.5, sideSign * 7, 10);
        ctx.stroke();
      }
      ctx.restore();
    };

    this.drawHeadphonesBack(ctx);
    drawCustomEar(-1, lTwitch);
    drawCustomEar(1, rTwitch);

    ctx.shadowBlur =0; /* perf: no per-frame blur */
    ctx.shadowOffsetY = 0;
    const wShift = this.faceTurnX * 0.72;

    // Blush on petting / chin scratch / kneading / treat bliss (or permanent soft blush when blushAlways is true)
    const blushFloor = contour.blushAlways ? 0.62 : 0;
    const customBlushAmt = Math.max(
      blushFloor,
      this.brain.squintAmount,
      this.brain.chinAmount * 1.15,
      this.brain.kneadAmount * 0.85,
      this.brain.treatBlissAmt * 1.25,
    );
    const blushX = 30 * (0.55 + 0.45 * contour.eyeSpacing);
    const blushY = 13 + contour.eyeOffsetY * 6.0;
    const bScale = contour.blushScale;
    if (s.blushColor && customBlushAmt > 0.12) {
      ctx.save();
      ctx.globalAlpha = 0.42 * Math.min(1.25, customBlushAmt);
      ctx.fillStyle = s.blushColor;
      ctx.beginPath();
      ctx.ellipse(wShift - blushX, blushY, 8.5 * bScale, 4.6 * bScale, -0.08, 0, Math.PI * 2);
      ctx.ellipse(wShift + blushX, blushY, 8.5 * bScale, 4.6 * bScale, 0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (this.brain.chinAmount > 0.2 || this.brain.treatBlissAmt > 0.16 || contour.blushAlways) {
      ctx.save();
      ctx.globalAlpha = Math.max(contour.blushAlways ? 0.28 : 0, 0.24 * this.brain.chinAmount, 0.34 * this.brain.treatBlissAmt);
      ctx.fillStyle = '#ffa8ba';
      ctx.beginPath();
      ctx.ellipse(wShift - blushX, blushY + 1, 7.5 * bScale, 4.0 * bScale, -0.08, 0, Math.PI * 2);
      ctx.ellipse(wShift + blushX, blushY + 1, 7.5 * bScale, 4.0 * bScale, 0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Nose (supports cat / round / wide / small / none + noseScale + noseOffsetY)
    const customMouthOpen = Math.max(this.brain.yawnAmount, this.brain.tailYowlAmount);
    const customNoseWiggleY = -1.4 * this.brain.boopCrossEye - 1.3 * Math.max(this.brain.yawnAmount, this.brain.tailYowlAmount * 0.85);
    const noseBaseY = 11.4 + contour.noseOffsetY * 7.0 + customNoseWiggleY;
    const nScale = contour.noseScale;
    if (s.noseColor && contour.noseShape !== 'none') {
      ctx.save();
      ctx.translate(wShift, noseBaseY);
      ctx.scale(nScale, nScale);
      ctx.fillStyle = s.noseColor;
      ctx.beginPath();
      if (contour.noseShape === 'round') {
        ctx.ellipse(0, 0, 4.3, 3.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.32)';
        ctx.beginPath();
        ctx.ellipse(-1.2, -1.0, 1.3, 0.8, -0.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (contour.noseShape === 'wide') {
        ctx.moveTo(-6.2, -1.8);
        ctx.quadraticCurveTo(0, -3.2, 6.2, -1.8);
        ctx.quadraticCurveTo(5.2, 2.8, 0, 3.4);
        ctx.quadraticCurveTo(-5.2, 2.8, -6.2, -1.8);
        ctx.closePath();
        ctx.fill();
      } else if (contour.noseShape === 'small') {
        ctx.ellipse(0, 0, 2.6, 2.0, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.moveTo(-4.1, -1.8);
        ctx.quadraticCurveTo(0, -2.9, 4.1, -1.8);
        ctx.quadraticCurveTo(3.2, 2.4, 0, 2.9);
        ctx.quadraticCurveTo(-3.2, 2.4, -4.1, -1.8);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Mouth (supports w / smile / flat / open / blep / none + mouthScale + mouthOffsetY)
    const mouthBaseY = 16.6 + contour.mouthOffsetY * 7.0;
    const mScale = contour.mouthScale;
    if (s.mouthColor && contour.mouthShape !== 'none' && customMouthOpen < 0.12) {
      ctx.save();
      ctx.globalAlpha = 1 - customMouthOpen / 0.12;
      ctx.translate(wShift, mouthBaseY);
      ctx.scale(mScale, mScale);
      ctx.strokeStyle = s.mouthColor;
      ctx.lineWidth = 1.35 / Math.max(0.75, Math.sqrt(mScale));
      ctx.lineCap = 'round';
      if (contour.mouthShape === 'smile') {
        ctx.beginPath();
        ctx.moveTo(-6.2, -0.5);
        ctx.quadraticCurveTo(0, 4.6, 6.2, -0.5);
        ctx.stroke();
      } else if (contour.mouthShape === 'flat') {
        ctx.beginPath();
        ctx.moveTo(-5.8, 0.6);
        ctx.quadraticCurveTo(0, 0.2, 5.8, 0.6);
        ctx.stroke();
      } else if (contour.mouthShape === 'open') {
        ctx.fillStyle = '#c85b6f';
        ctx.beginPath();
        ctx.ellipse(0, 1.5, 3.2, 3.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        // Classic 'w' or 'blep' (blep adds adorable tiny pink sticking-out tongue below center!)
        if (contour.mouthShape === 'blep') {
          ctx.fillStyle = '#f489a0';
          ctx.beginPath();
          ctx.moveTo(-2.7, 0.6);
          ctx.bezierCurveTo(-3.0, 5.6, 3.0, 5.6, 2.7, 0.6);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#d4667e';
          ctx.lineWidth = 0.9;
          ctx.stroke();
          ctx.strokeStyle = s.mouthColor;
          ctx.lineWidth = 1.35 / Math.max(0.75, Math.sqrt(mScale));
        }
        ctx.beginPath();
        ctx.moveTo(-5.8, 0.0);
        ctx.quadraticCurveTo(-2.9, 3.0, 0, -0.2);
        ctx.quadraticCurveTo(2.9, 3.0, 5.8, 0.0);
        ctx.stroke();
      }
      ctx.restore();
    }
    this.drawYawnOrLickMouth(ctx, wShift, s.mouthColor || s.outlineColor || '#3a232b');

    // Whiskers (whiskerLength = 0 cleanly hides whiskers for non-cat animals!)
    if (contour.whiskerLength > 0.01) {
      const whiskerAnchorX = 34 * (0.55 + 0.45 * hwScale);
      ctx.strokeStyle = s.whiskerColor;
      ctx.lineWidth = 1.1;
      ctx.lineCap = 'round';
      const leftLen = Math.max(8, 12 - this.faceTurnX * 0.55) * contour.whiskerLength;
      const rightLen = Math.max(8, 12 + this.faceTurnX * 0.55) * contour.whiskerLength;
      for (let i = 0; i < 3; i++) {
        const wy = 16 + i * 5.0;
        const slant = (2.0 + i * 1.1) * Math.min(1.25, contour.whiskerLength);
        ctx.beginPath();
        ctx.moveTo(-whiskerAnchorX + wShift, wy);
        ctx.lineTo(-whiskerAnchorX + wShift - leftLen, wy + slant);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(whiskerAnchorX + wShift, wy);
        ctx.lineTo(whiskerAnchorX + wShift + rightLen, wy + slant);
        ctx.stroke();
      }
    }

    this.drawCustomEyes(ctx, s, wShift, -1 + contour.eyeOffsetY * 11.0);
    this.drawHeadphonesFront(ctx);

    ctx.restore();
    ctx.restore();
  }

  private drawCustomEyes(ctx: CanvasRenderingContext2D, s: ResolvedSkin, cx: number, eyeY: number): void {
    const nowEye = this.clock.now();
    const slowBlinkVal =
      this.brain.idleAct && this.brain.idleAct.kind === 'slowBlink'
        ? 0.92 * Math.sin(Math.max(0, Math.min(1, (nowEye - this.brain.idleAct.t0) / this.brain.idleAct.dur)) * Math.PI)
        : 0;
    const blinkVal = Math.max(this.isBlinking ? 1 - Math.abs(this.blinkProgress - 1) : 0, slowBlinkVal);
    const yawnClose = Math.min(1, this.brain.yawnAmount * 1.45);
    const stretchClose = Math.min(1, this.brain.stretchAmount * 1.25);
    const groomClose = Math.min(0.85, this.brain.groomAmount * 0.95);
    const closedness = Math.max(
      blinkVal,
      this.brain.squintAmount * 0.85,
      this.brain.privacyClose,
      this.brain.sleepAmount,
      this.brain.dozeLidClose,
      yawnClose,
      stretchClose,
      groomClose,
    );
    const curious = Math.min(1, this.brain.curiousAmount);
    const scruff = Math.min(1, this.brain.scruffAmount);
    const cross = this.brain.crossAmount;
    const contour = s.contour;
    const eScale = contour.eyeScale;
    const eAspect = contour.eyeAspect;
    const eyeXs = [cx - 23.0 * contour.eyeSpacing, cx + 23.0 * contour.eyeSpacing];
    const rx = (14.8 * eScale + this.typingHunch * 1.0) * (1 + curious * 0.06 + scruff * 0.09);
    const ry = (13.4 * eScale * eAspect - this.typingHunch * 0.5) * (1 + curious * 0.09 + scruff * 0.13);

    for (let idx = 0; idx < 2; idx++) {
      const side: -1 | 1 = idx === 0 ? -1 : 1;
      ctx.save();
      ctx.translate(eyeXs[idx], eyeY);

      if (this.brain.privacyClose > 0.45 || this.brain.sleepAmount > 0.52) {
        ctx.strokeStyle = s.squintColor;
        ctx.lineWidth = 2.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-13.5 * eScale, -0.5);
        ctx.quadraticCurveTo(0, 5.2 * eScale, 13.5 * eScale, -0.5);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      const forceOpen = this.brain.boopCrossEye > 0.05 || this.brain.dizzyAmount > 0.05;
      if (!forceOpen && (yawnClose > 0.48 || stretchClose > 0.52 || this.brain.treatBlissAmt > 0.36 || (this.brain.chinAmount > 0.36 && blinkVal < 0.3))) {
        ctx.strokeStyle = s.squintColor;
        ctx.lineWidth = 2.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-12.5 * eScale, 2.2);
        ctx.quadraticCurveTo(0, -4.8 * eScale, 12.5 * eScale, 2.2);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      if (!forceOpen && (this.brain.squintAmount > 0.38 || groomClose > 0.48) && blinkVal < 0.3) {
        if (s.squintGlowColor) {
          ctx.strokeStyle = s.squintGlowColor;
          ctx.lineWidth = 4.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-12.5 * eScale, 0.2);
          ctx.quadraticCurveTo(0, 2.2 * eScale, 12.5 * eScale, 1.8);
          ctx.stroke();
        }
        ctx.strokeStyle = s.squintColor;
        ctx.lineWidth = 2.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-13.5 * eScale, -0.5);
        ctx.quadraticCurveTo(0, 1.4 * eScale, 13.5 * eScale, 1.2);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      const closednessEff = this.brain.dizzyAmount > 0.05 ? 0 : closedness;
      const openRy = Math.max(1.2, ry * (1 - closednessEff));
      const curiousTilt = (idx === 0 ? -0.1 : 0.1) * (0.25 + this.typingHunch * 0.75) * (1 - scruff * 0.8);
      ctx.rotate(curiousTilt - side * contour.eyeTilt);

      const restSquint = this.brain.dizzyAmount > 0.2 ? 0 : contour.eyeSquint;
      const lidEff = this.brain.dizzyAmount > 0.2 ? 0 : Math.max(cross, this.brain.tailGlanceAmount * 0.45, this.brain.treatImpatientAmt * 0.62);
      const hasLid = lidEff > 0.04 || restSquint > 0.02;
      const restDrop = -openRy + openRy * 1.12 * restSquint;
      const innerDrop = Math.max(restDrop, -openRy + openRy * 0.90 * lidEff);
      const outerDrop = Math.max(restDrop, -openRy + openRy * 0.56 * lidEff);
      const leftDrop = idx === 0 ? outerDrop : innerDrop;
      const rightDrop = idx === 0 ? innerDrop : outerDrop;

      // Clip the eye cleanly below the upper eyelid (grumpy anger or Tibetan-fox half-lidded restSquint)
      ctx.save();
      if (hasLid) {
        ctx.beginPath();
        ctx.moveTo(-rx - 4, leftDrop);
        ctx.lineTo(rx + 4, rightDrop);
        ctx.lineTo(rx + 4, openRy + 4);
        ctx.lineTo(-rx - 4, openRy + 4);
        ctx.closePath();
        ctx.clip();
      }

      const eyeTopCol = idx === 1 ? s.rightEyeColorTop : s.eyeColorTop;
      const eyeBotCol = idx === 1 ? s.rightEyeColorBottom : s.eyeColorBottom;
      const irisGrad = ctx.createLinearGradient(0, -openRy, 0, openRy);
      irisGrad.addColorStop(0.0, eyeTopCol);
      irisGrad.addColorStop(1.0, eyeBotCol);
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, openRy, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.clip();
      if (openRy > 3.2) {
        const normalAlpha = 1 - this.brain.dizzyAmount;
        if (normalAlpha > 0.02) {
          ctx.save();
          if (normalAlpha < 0.99) ctx.globalAlpha *= normalAlpha;
          const boopShrink = 1 - this.brain.boopCrossEye * 0.26;
          const pMul = contour.pupilScale * eScale;
          const pShape = contour.pupilShape;
          let pupilRx: number;
          let pupilRy: number;
          if (pShape === 'round') {
            const rP = (7.4 + curious * 3.4 + scruff * 2.8 + this.brain.typingEnergy * 0.6) * pMul * (1 - cross * 0.24) * boopShrink;
            pupilRx = Math.min(rx - 2.2, rP);
            pupilRy = Math.min(openRy - 1.4, rP);
          } else if (pShape === 'slit') {
            pupilRx = Math.min(
              rx - 2.4,
              (2.8 + curious * 4.6 + scruff * 3.8 + this.brain.typingEnergy * 0.4) * pMul * (1 - cross * 0.35) * boopShrink,
            );
            pupilRy = Math.min(
              openRy - 1.0,
              (9.8 + curious * 1.4 + scruff * 1.6) * pMul * eAspect * boopShrink,
            );
          } else if (pShape === 'dot') {
            const rDot = (4.0 + curious * 1.8 + scruff * 1.6) * pMul * boopShrink;
            pupilRx = Math.min(rx - 2.4, rDot);
            pupilRy = Math.min(openRy - 1.4, rDot);
          } else {
            pupilRx = Math.min(
              rx - 2.4,
              (6.2 + curious * 4.2 + scruff * 3.4 + this.brain.typingEnergy * 0.8) * pMul * (1 - cross * 0.34) * boopShrink,
            );
            pupilRy = Math.min(
              openRy - 1.4,
              (8.8 + curious * 1.9 + scruff * 2.2) * pMul * eAspect * (1 - cross * 0.08) * boopShrink,
            );
          }
          const maxTravelX = Math.max(2.0, rx - pupilRx - 1.0);
          const maxTravelY = Math.max(1.8, openRy - pupilRy - 0.6);
          const crossEyeDir = idx === 0 ? 1 : -1;
          const gazeXEff =
            this.eyeLookX * (1 - this.brain.boopCrossEye) + crossEyeDir * 1.0 * this.brain.boopCrossEye;
          const gazeYEff =
            this.eyeLookY * (1 - this.brain.boopCrossEye) + 0.48 * this.brain.boopCrossEye;
          const px = Math.max(-maxTravelX, Math.min(maxTravelX, gazeXEff * maxTravelX));
          const py = Math.max(-maxTravelY, Math.min(maxTravelY, gazeYEff * maxTravelY));
          ctx.fillStyle = s.pupilColor;
          ctx.beginPath();
          if (pShape === 'slit') {
            ctx.moveTo(px, py - pupilRy);
            ctx.quadraticCurveTo(px + pupilRx * 1.35, py, px, py + pupilRy);
            ctx.quadraticCurveTo(px - pupilRx * 1.35, py, px, py - pupilRy);
            ctx.closePath();
          } else {
            ctx.ellipse(px, py, pupilRx, pupilRy, 0, 0, Math.PI * 2);
          }
          ctx.fill();

          if (pShape === 'star') {
            const sr = Math.max(2.6, Math.min(pupilRx, pupilRy) * 0.82);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
            ctx.beginPath();
            for (let k = 0; k < 8; k++) {
              const ang = (k / 8) * Math.PI * 2 - Math.PI / 2;
              const rad = k % 2 === 0 ? sr : sr * 0.32;
              const sx = px + Math.cos(ang) * rad;
              const sy = py + Math.sin(ang) * rad;
              if (k === 0) ctx.moveTo(sx, sy);
              else ctx.lineTo(sx, sy);
            }
            ctx.closePath();
            ctx.fill();
          }

          const sparkleBoost = Math.max(curious, scruff * 0.75, this.brain.boopCrossEye * 0.65);
          if (s.eyeCatchlight || sparkleBoost > 0.25) {
            const ca = s.eyeCatchlight ? 0.94 : Math.min(0.92, sparkleBoost * 0.95);
            ctx.fillStyle = `rgba(255, 255, 255, ${ca.toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(
              px - (3.6 + sparkleBoost * 0.8) * eScale,
              py - (4.0 + sparkleBoost * 0.5) * eScale,
              (2.5 + sparkleBoost * 0.7) * Math.max(0.7, eScale),
              0,
              Math.PI * 2,
            );
            ctx.fill();
            ctx.fillStyle = `rgba(255, 255, 255, ${(ca * 0.76).toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(px + 3.2 * eScale, py + 3.2 * eScale, (1.2 + sparkleBoost * 0.4) * Math.max(0.7, eScale), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
        if (this.brain.dizzyAmount > 0.02) {
          this.drawDizzySpiralEye(ctx, rx, openRy, side, s.pupilColor, this.brain.dizzyAmount);
        }
      }
      ctx.restore();

      if (s.eyeRimColor && openRy > 2.2) {
        ctx.strokeStyle = s.eyeRimColor;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, openRy, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore(); // end grumpy eyelid clip

      if (hasLid && openRy > 2.2) {
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(0, 0, rx + 0.9, openRy + 0.9, 0, 0, Math.PI * 2);
        ctx.clip();
        ctx.strokeStyle = s.eyeRimColor || s.outlineColor || '#262426';
        ctx.lineWidth = 1.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-rx - 2, leftDrop);
        ctx.lineTo(rx + 2, rightDrop);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();

      // Optional sculpted eyebrows (soft / thick Shiba dots / angry / worried)
      if (contour.eyebrowStyle !== 'none') {
        ctx.save();
        const browY = eyeY - ry - 5.5;
        ctx.translate(eyeXs[idx], browY);
        ctx.fillStyle = s.eyebrowColor;
        ctx.strokeStyle = s.eyebrowColor;
        ctx.lineCap = 'round';
        if (contour.eyebrowStyle === 'thick') {
          ctx.beginPath();
          ctx.ellipse(side * -1.5, 0, 5.4 * eScale, 3.3 * eScale, side * -0.18, 0, Math.PI * 2);
          ctx.fill();
        } else if (contour.eyebrowStyle === 'angry') {
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(side * -9.5 * eScale, 2.8);
          ctx.lineTo(side * 9.5 * eScale, -3.0);
          ctx.stroke();
        } else if (contour.eyebrowStyle === 'worried') {
          ctx.lineWidth = 2.3;
          ctx.beginPath();
          ctx.moveTo(side * -9.0 * eScale, -2.6);
          ctx.quadraticCurveTo(0, -1.0, side * 9.5 * eScale, 2.8);
          ctx.stroke();
        } else {
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(side * -9.5 * eScale, 1.2);
          ctx.quadraticCurveTo(0, -3.4, side * 9.5 * eScale, 1.4);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  private drawCustomPlumpArm(
    ctx: CanvasRenderingContext2D,
    s: ResolvedSkin,
    side: 'left' | 'right',
    sx: number,
    sy: number,
    px: number,
    py: number,
    squash: number,
    withCrease: boolean,
    isSmear = false,
  ): void {
    // Keep dark-coat tuxedo shoulders cleanly outside the white chest bib
    if (s.isDarkBase && s.bellyBibColor) {
      sx += side === 'left' ? -5 : 5;
    }

    const dx = px - sx;
    const dy = py - sy;
    const len = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const wristDist = Math.max(6, len - 8);
    const wx = sx + ux * wristDist;
    const wy = sy + uy * wristDist;
    const rShoulder = s.isDarkBase && s.bellyBibColor ? 13.8 : 15.2;
    const rWrist = 10.8;
    const pawRx = 14.8 * (1 + squash * 0.14);
    const pawRy = 12.0 * (1 - squash * 0.12);

    // Subtle organic plush kitten-arm bow (eliminates stiff straight-stick look!)
    const bowSide = side === 'left' ? -1 : 1;
    const bowAmp = Math.min(7.5, len * 0.052);
    const midX = (sx + wx) * 0.5 + bowSide * bowAmp * Math.abs(uy);
    const midY = (sy + wy) * 0.5 + bowAmp * 0.45 * Math.abs(ux);

    ctx.save();
    const traceArmPath = () => {
      ctx.beginPath();
      ctx.moveTo(sx + nx * rShoulder, sy + ny * rShoulder);
      ctx.quadraticCurveTo(
        midX + nx * (rShoulder * 0.86),
        midY + ny * (rShoulder * 0.86),
        wx + nx * rWrist,
        wy + ny * rWrist,
      );
      ctx.lineTo(wx - nx * rWrist, wy - ny * rWrist);
      ctx.quadraticCurveTo(
        midX - nx * (rShoulder * 0.86),
        midY - ny * (rShoulder * 0.86),
        sx - nx * rShoulder,
        sy - ny * rShoulder,
      );
      ctx.closePath();
    };

    // Match the true rendered flank coat tone (toasted beige on Siamese; orange/charcoal flank patches on Calico!)
    const calicoPatchTone =
      s.pattern === 'calico'
        ? side === 'left'
          ? (s.maskColor || '#ea9446')
          : (s.calicoPatchColor || '#3c3634')
        : null;
    const flankTone = calicoPatchTone
      ? calicoPatchTone
      : s.flankColor
        ? blendHex(s.furSecondaryColor, s.flankColor, 0.45)
        : s.furColor;
    const contrastingArm = s.armColor.toLowerCase() !== s.furColor.toLowerCase();
    const armGrad = ctx.createLinearGradient(sx, sy, px, py);
    if (isSmear) {
      // Soft motion trail ONLY behind moving lower forearm & paw — never a ghost stick on the chest!
      armGrad.addColorStop(0.0, colorWithAlpha(s.armColor, 0.0));
      armGrad.addColorStop(0.45, colorWithAlpha(s.armColor, 0.0));
      armGrad.addColorStop(0.75, colorWithAlpha(s.armColor, 0.56));
      armGrad.addColorStop(1.0, colorWithAlpha(s.pawColor, 0.84));
    } else if (calicoPatchTone) {
      // Calico: upper shoulder flows seamlessly out of the side patch (orange left / charcoal right) into cute white kitten mittens!
      armGrad.addColorStop(0.0, colorWithAlpha(calicoPatchTone, 0.0));
      armGrad.addColorStop(0.09, colorWithAlpha(calicoPatchTone, 1.0));
      armGrad.addColorStop(0.28, colorWithAlpha(calicoPatchTone, 1.0));
      armGrad.addColorStop(0.46, colorWithAlpha(s.armColor, 1.0));
      armGrad.addColorStop(1.0, colorWithAlpha(s.armColor, 1.0));
    } else if (contrastingArm) {
      // Authentic colourpoint transition (e.g. Siamese): melts invisibly out of toasted flank into smooth espresso stockings & chocolate paws!
      const midMocha = blendHex(flankTone, s.armColor, 0.55);
      armGrad.addColorStop(0.0, colorWithAlpha(flankTone, 0.0));
      armGrad.addColorStop(0.11, colorWithAlpha(flankTone, 1.0));
      armGrad.addColorStop(0.24, colorWithAlpha(flankTone, 1.0));
      armGrad.addColorStop(0.56, colorWithAlpha(midMocha, 1.0));
      armGrad.addColorStop(0.84, colorWithAlpha(s.armColor, 1.0));
      armGrad.addColorStop(1.0, colorWithAlpha(s.pawColor, 1.0));
    } else if (s.isDarkBase) {
      // Dark-coat skins (e.g. Tuxedo): crisp clean shoulder on black flank without soft grey feathering onto white bib!
      armGrad.addColorStop(0.0, colorWithAlpha(s.armColor, 0.0));
      armGrad.addColorStop(0.04, colorWithAlpha(s.armColor, 1.0));
      armGrad.addColorStop(1.0, colorWithAlpha(s.armColor, 1.0));
    } else {
      // Same-coat light skins (Orange Tabby, solid): brisk seamless shoulder merge with ZERO body-outline bleed!
      armGrad.addColorStop(0.0, colorWithAlpha(s.armColor, 0.0));
      armGrad.addColorStop(0.10, colorWithAlpha(s.armColor, 1.0));
      armGrad.addColorStop(1.0, colorWithAlpha(s.armColor, 1.0));
    }

    ctx.fillStyle = armGrad;
    traceArmPath();
    ctx.fill();

    // Custom arm spots
    const armPart = side === 'left' ? 'leftArm' : 'rightArm';
    const armSpots = isSmear ? [] : s.spots.filter((sp) => sp.part === armPart);
    if (armSpots.length > 0 && len > 24) {
      const armAng = Math.atan2(dy, dx);
      ctx.save();
      traceArmPath();
      ctx.clip();
      for (const sp of armSpots) {
        const frac = Math.max(0.1, Math.min(0.9, sp.x));
        ctx.fillStyle = colorWithAlpha(sp.color, sp.opacity ?? 0.85);
        ctx.beginPath();
        ctx.ellipse(
          sx + ux * (len * frac) + nx * sp.y,
          sy + uy * (len * frac) + ny * sp.y,
          Math.max(2, sp.rx),
          Math.max(2, sp.ry),
          armAng + (sp.rotation || 0),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.restore();
    }

    // Mitten paw ball
    ctx.save();
    if (!isSmear && !s.isDarkBase && !this.chromaKeyBg) {
      ctx.shadowColor = 'rgba(36, 32, 30, 0.22)';
      ctx.shadowBlur = 0; /* perf: no per-frame blur */
      ctx.shadowOffsetY = 1.5;
    }
    ctx.fillStyle = s.pawColor;
    ctx.beginPath();
    ctx.ellipse(px, py, pawRx, pawRy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const edgeColor = s.pawOutlineColor || s.outlineColor;
    if (!isSmear && edgeColor) {
      ctx.lineWidth = 1.65;
      ctx.lineCap = 'round';
      const startFrac = withCrease ? 0.22 : 0.16;
      for (const sgn of [-1, 1]) {
        // Exact de Casteljau subdivision of bowed quadratic arm contour from startFrac..1.0
        const p0x = sx + nx * sgn * rShoulder;
        const p0y = sy + ny * sgn * rShoulder;
        const p1x = midX + nx * sgn * (rShoulder * 0.86);
        const p1y = midY + ny * sgn * (rShoulder * 0.86);
        const p2x = wx + nx * sgn * rWrist;
        const p2y = wy + ny * sgn * rWrist;

        const q0x = p0x + (p1x - p0x) * startFrac;
        const q0y = p0y + (p1y - p0y) * startFrac;
        const q1x = p1x + (p2x - p1x) * startFrac;
        const q1y = p1y + (p2y - p1y) * startFrac;
        const esx = q0x + (q1x - q0x) * startFrac;
        const esy = q0y + (q1y - q0y) * startFrac;

        const edgeGrad = ctx.createLinearGradient(esx, esy, p2x, p2y);
        edgeGrad.addColorStop(0.0, colorWithAlpha(edgeColor, 0.0));
        edgeGrad.addColorStop(0.28, colorWithAlpha(edgeColor, 0.74));
        edgeGrad.addColorStop(1.0, colorWithAlpha(edgeColor, 0.90));

        ctx.strokeStyle = edgeGrad;
        ctx.beginPath();
        ctx.moveTo(esx, esy);
        ctx.quadraticCurveTo(q1x, q1y, p2x, p2y);
        ctx.stroke();
      }
      const pawAng = Math.atan2(dy, dx);
      ctx.strokeStyle = colorWithAlpha(edgeColor, 0.92);
      ctx.beginPath();
      ctx.ellipse(px, py, pawRx, pawRy, 0, pawAng - Math.PI * 0.62, pawAng + Math.PI * 0.62);
      ctx.stroke();
    } else if (!isSmear && s.armCreaseColor && withCrease && len > 28) {
      for (const sgn of [-1, 1]) {
        const csx = sx + ux * (len * 0.20) + nx * sgn * (rShoulder * 0.86);
        const csy = sy + uy * (len * 0.20) + ny * sgn * (rShoulder * 0.86);
        const cex = sx + ux * (len * 0.78) + nx * sgn * (rWrist * 1.02);
        const cey = sy + uy * (len * 0.78) + ny * sgn * (rWrist * 1.02);
        const creaseGrad = ctx.createLinearGradient(csx, csy, cex, cey);
        creaseGrad.addColorStop(0.0, colorWithAlpha(s.armCreaseColor, 0.0));
        creaseGrad.addColorStop(0.26, colorWithAlpha(s.armCreaseColor, 0.85));
        creaseGrad.addColorStop(0.84, colorWithAlpha(s.armCreaseColor, 0.72));
        creaseGrad.addColorStop(1.0, colorWithAlpha(s.armCreaseColor, 0.0));
        ctx.strokeStyle = creaseGrad;
        ctx.lineWidth = 1.3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(csx, csy);
        ctx.lineTo(cex, cey);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawCustomBentArm(
    ctx: CanvasRenderingContext2D,
    s: ResolvedSkin,
    paw: PawState,
    breath: number,
    alpha: number,
  ): void {
    const sh = this.getLiveShoulder(paw, breath);
    const cp = this.getLiveCurledPawPos(paw, breath);
    const sign = paw.side === 'left' ? -1 : 1;
    const elbowX = sh.x + sign * 8;
    const elbowY = cp.y + 8;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const calicoPatchTone =
      s.pattern === 'calico'
        ? paw.side === 'left'
          ? (s.maskColor || '#ea9446')
          : (s.calicoPatchColor || '#3c3634')
        : null;
    const flankTone = calicoPatchTone
      ? calicoPatchTone
      : s.flankColor
        ? blendHex(s.furSecondaryColor, s.flankColor, 0.45)
        : s.furColor;
    const contrastingArm = s.armColor.toLowerCase() !== s.furColor.toLowerCase();
    const bentGrad = ctx.createLinearGradient(sh.x, sh.y, cp.x, cp.y);
    if (calicoPatchTone) {
      bentGrad.addColorStop(0.0, colorWithAlpha(calicoPatchTone, 0.0));
      bentGrad.addColorStop(0.16, colorWithAlpha(calicoPatchTone, 1.0));
      bentGrad.addColorStop(0.45, colorWithAlpha(s.armColor, 1.0));
      bentGrad.addColorStop(1.0, colorWithAlpha(s.armColor, 1.0));
    } else if (contrastingArm) {
      const midMocha = blendHex(flankTone, s.armColor, 0.55);
      bentGrad.addColorStop(0.0, colorWithAlpha(flankTone, 0.0));
      bentGrad.addColorStop(0.18, colorWithAlpha(flankTone, 1.0));
      bentGrad.addColorStop(0.56, colorWithAlpha(midMocha, 1.0));
      bentGrad.addColorStop(0.86, colorWithAlpha(s.armColor, 1.0));
      bentGrad.addColorStop(1.0, colorWithAlpha(s.pawColor, 1.0));
    } else {
      bentGrad.addColorStop(0.0, colorWithAlpha(s.armColor, 0.0));
      bentGrad.addColorStop(0.16, colorWithAlpha(s.armColor, 1.0));
      bentGrad.addColorStop(1.0, colorWithAlpha(s.armColor, 1.0));
    }

    ctx.strokeStyle = bentGrad;
    ctx.lineWidth = 21;
    ctx.beginPath();
    ctx.moveTo(sh.x, sh.y);
    ctx.quadraticCurveTo(elbowX, elbowY, cp.x, cp.y);
    ctx.stroke();

    const armPart = paw.side === 'left' ? 'leftArm' : 'rightArm';
    for (const sp of s.spots) {
      if (sp.part !== armPart) continue;
      ctx.save();
      ctx.fillStyle = colorWithAlpha(sp.color, sp.opacity ?? 0.82);
      ctx.beginPath();
      ctx.ellipse((elbowX + cp.x) * 0.5, (elbowY + cp.y) * 0.5, Math.min(8, sp.rx), Math.min(6, sp.ry), -0.3 * sign, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = s.pawColor;
    ctx.beginPath();
    ctx.ellipse(cp.x, cp.y, 12.8, 11.2, sign * 0.2, 0, Math.PI * 2);
    ctx.fill();

    const outlineCol = s.pawOutlineColor || s.legLineColor;
    const outlineGrad = ctx.createLinearGradient(elbowX, elbowY - 12, cp.x, cp.y + 12);
    outlineGrad.addColorStop(0.0, colorWithAlpha(outlineCol, 0.0));
    outlineGrad.addColorStop(0.28, colorWithAlpha(outlineCol, 0.68));
    outlineGrad.addColorStop(0.86, colorWithAlpha(outlineCol, 0.78));
    outlineGrad.addColorStop(1.0, colorWithAlpha(outlineCol, 0.35));

    ctx.strokeStyle = outlineGrad;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(elbowX + sign * 8, elbowY - 16);
    ctx.quadraticCurveTo(elbowX + sign * 4, elbowY + 12, cp.x + sign * 2, cp.y + 10);
    ctx.quadraticCurveTo(cp.x - sign * 11, cp.y + 8, cp.x - sign * 12, cp.y - 4);
    ctx.stroke();
    ctx.restore();
  }

  private drawCustomIdleLegDetails(
    ctx: CanvasRenderingContext2D,
    s: ResolvedSkin,
    paw: PawState,
    topSp: Vec2,
    midSp: Vec2,
    botSp: Vec2,
    sign: -1 | 1,
    outerTopX: number,
    outerBotX: number,
    innerTopX: number,
    innerBotX: number,
  ): void {
    const armPart = paw.side === 'left' ? 'leftArm' : 'rightArm';
    for (const sp of s.spots) {
      if (sp.part !== armPart) continue;
      ctx.save();
      ctx.globalAlpha = sp.opacity ?? 0.82;
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.ellipse(midSp.x + sign * 21, midSp.y + (sp.x - 0.5) * 28, Math.max(3, sp.rx * 0.8), Math.max(3, sp.ry * 1.1), 0.2 * sign, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Optional cute white mittens at the bottom of idle seated legs when pawColor differs from furColor!
    if (s.pawColor !== s.furColor) {
      ctx.save();
      ctx.fillStyle = s.pawColor;
      ctx.beginPath();
      ctx.ellipse(botSp.x + sign * 22, botSp.y - 4, 13.5, 9.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.strokeStyle = s.legLineColor;
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(outerTopX, topSp.y);
    ctx.quadraticCurveTo(midSp.x + sign * 41, midSp.y, outerBotX, botSp.y - 1);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(innerTopX, topSp.y + 10);
    ctx.lineTo(innerBotX, botSp.y - 1);
    ctx.stroke();
  }

  roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  trapezoidPath(
    ctx: CanvasRenderingContext2D,
    topHalfW: number,
    botHalfW: number,
    topY: number,
    botY: number,
    r: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(-topHalfW + r, topY);
    ctx.lineTo(topHalfW - r, topY);
    ctx.quadraticCurveTo(topHalfW, topY, topHalfW + 1, topY + r);
    ctx.lineTo(botHalfW, botY - r);
    ctx.quadraticCurveTo(botHalfW, botY, botHalfW - r, botY);
    ctx.lineTo(-botHalfW + r, botY);
    ctx.quadraticCurveTo(-botHalfW, botY, -botHalfW, botY - r);
    ctx.lineTo(-topHalfW - 1, topY + r);
    ctx.quadraticCurveTo(-topHalfW, topY, -topHalfW + r, topY);
    ctx.closePath();
  }

  // ───────────── P1/B4a: Brain API kept on the engine (delegates to this.brain) ─────────────
  public setPrivacyMode(...a: Parameters<Brain2D['setPrivacyMode']>): ReturnType<Brain2D['setPrivacyMode']> {
    return this.brain.setPrivacyMode(...a);
  }
  public onPrivacyTyping(...a: Parameters<Brain2D['onPrivacyTyping']>): ReturnType<Brain2D['onPrivacyTyping']> {
    return this.brain.onPrivacyTyping(...a);
  }
  public startTreatMode(...a: Parameters<Brain2D['startTreatMode']>): ReturnType<Brain2D['startTreatMode']> {
    return this.brain.startTreatMode(...a);
  }
  public stopTreatMode(...a: Parameters<Brain2D['stopTreatMode']>): ReturnType<Brain2D['stopTreatMode']> {
    return this.brain.stopTreatMode(...a);
  }
  public setTreatFlavor(...a: Parameters<Brain2D['setTreatFlavor']>): ReturnType<Brain2D['setTreatFlavor']> {
    return this.brain.setTreatFlavor(...a);
  }
  public setTreatPointer(...a: Parameters<Brain2D['setTreatPointer']>): ReturnType<Brain2D['setTreatPointer']> {
    return this.brain.setTreatPointer(...a);
  }
  public setTreatAutoDemo(...a: Parameters<Brain2D['setTreatAutoDemo']>): ReturnType<Brain2D['setTreatAutoDemo']> {
    return this.brain.setTreatAutoDemo(...a);
  }
  public getSleepStatus(...a: Parameters<Brain2D['getSleepStatus']>): ReturnType<Brain2D['getSleepStatus']> {
    return this.brain.getSleepStatus(...a);
  }
  public getTreatStatus(...a: Parameters<Brain2D['getTreatStatus']>): ReturnType<Brain2D['getTreatStatus']> {
    return this.brain.getTreatStatus(...a);
  }
  public setTailKeyConfig(...a: Parameters<Brain2D['setTailKeyConfig']>): ReturnType<Brain2D['setTailKeyConfig']> {
    return this.brain.setTailKeyConfig(...a);
  }
  public setPeekEdge(...a: Parameters<Brain2D['setPeekEdge']>): ReturnType<Brain2D['setPeekEdge']> {
    return this.brain.setPeekEdge(...a);
  }
  public setPeekPreview(...a: Parameters<Brain2D['setPeekPreview']>): ReturnType<Brain2D['setPeekPreview']> {
    return this.brain.setPeekPreview(...a);
  }
  public getPeekEdge(...a: Parameters<Brain2D['getPeekEdge']>): ReturnType<Brain2D['getPeekEdge']> {
    return this.brain.getPeekEdge(...a);
  }
  public callCatByName(...a: Parameters<Brain2D['callCatByName']>): ReturnType<Brain2D['callCatByName']> {
    return this.brain.callCatByName(...a);
  }
  public applyRemoteTap(...a: Parameters<Brain2D['applyRemoteTap']>): ReturnType<Brain2D['applyRemoteTap']> {
    return this.brain.applyRemoteTap(...a);
  }
  public applyRemotePet(...a: Parameters<Brain2D['applyRemotePet']>): ReturnType<Brain2D['applyRemotePet']> {
    return this.brain.applyRemotePet(...a);
  }
  public setDragging(...a: Parameters<Brain2D['setDragging']>): ReturnType<Brain2D['setDragging']> {
    return this.brain.setDragging(...a);
  }
  public updateDragVelocity(...a: Parameters<Brain2D['updateDragVelocity']>): ReturnType<Brain2D['updateDragVelocity']> {
    return this.brain.updateDragVelocity(...a);
  }
  public getStateSummary(...a: Parameters<Brain2D['getStateSummary']>): ReturnType<Brain2D['getStateSummary']> {
    return this.brain.getStateSummary(...a);
  }
  public setEyeGazeMode(...a: Parameters<Brain2D['setEyeGazeMode']>): ReturnType<Brain2D['setEyeGazeMode']> {
    return this.brain.setEyeGazeMode(...a);
  }
  public onPointerSpeedSample(...a: Parameters<Brain2D['onPointerSpeedSample']>): ReturnType<Brain2D['onPointerSpeedSample']> {
    return this.brain.onPointerSpeedSample(...a);
  }
  public triggerCuriousDemo(...a: Parameters<Brain2D['triggerCuriousDemo']>): ReturnType<Brain2D['triggerCuriousDemo']> {
    return this.brain.triggerCuriousDemo(...a);
  }
  public triggerCrossDemo(...a: Parameters<Brain2D['triggerCrossDemo']>): ReturnType<Brain2D['triggerCrossDemo']> {
    return this.brain.triggerCrossDemo(...a);
  }
  public triggerSleepDemo(...a: Parameters<Brain2D['triggerSleepDemo']>): ReturnType<Brain2D['triggerSleepDemo']> {
    return this.brain.triggerSleepDemo(...a);
  }
  public triggerWagDemo(...a: Parameters<Brain2D['triggerWagDemo']>): ReturnType<Brain2D['triggerWagDemo']> {
    return this.brain.triggerWagDemo(...a);
  }
  public triggerHappyDemo(...a: Parameters<Brain2D['triggerHappyDemo']>): ReturnType<Brain2D['triggerHappyDemo']> {
    return this.brain.triggerHappyDemo(...a);
  }
  public triggerWakeDemo(...a: Parameters<Brain2D['triggerWakeDemo']>): ReturnType<Brain2D['triggerWakeDemo']> {
    return this.brain.triggerWakeDemo(...a);
  }
  public triggerDozeDemo(...a: Parameters<Brain2D['triggerDozeDemo']>): ReturnType<Brain2D['triggerDozeDemo']> {
    return this.brain.triggerDozeDemo(...a);
  }
  public triggerYawnDemo(...a: Parameters<Brain2D['triggerYawnDemo']>): ReturnType<Brain2D['triggerYawnDemo']> {
    return this.brain.triggerYawnDemo(...a);
  }
  public triggerStretchDemo(...a: Parameters<Brain2D['triggerStretchDemo']>): ReturnType<Brain2D['triggerStretchDemo']> {
    return this.brain.triggerStretchDemo(...a);
  }
  public triggerGroomDemo(...a: Parameters<Brain2D['triggerGroomDemo']>): ReturnType<Brain2D['triggerGroomDemo']> {
    return this.brain.triggerGroomDemo(...a);
  }
  public triggerKneadDemo(...a: Parameters<Brain2D['triggerKneadDemo']>): ReturnType<Brain2D['triggerKneadDemo']> {
    return this.brain.triggerKneadDemo(...a);
  }
  public triggerScruffDemo(...a: Parameters<Brain2D['triggerScruffDemo']>): ReturnType<Brain2D['triggerScruffDemo']> {
    return this.brain.triggerScruffDemo(...a);
  }
  public triggerDizzyDemo(...a: Parameters<Brain2D['triggerDizzyDemo']>): ReturnType<Brain2D['triggerDizzyDemo']> {
    return this.brain.triggerDizzyDemo(...a);
  }
  public triggerBoopDemo(...a: Parameters<Brain2D['triggerBoopDemo']>): ReturnType<Brain2D['triggerBoopDemo']> {
    return this.brain.triggerBoopDemo(...a);
  }
  public triggerChinScratchDemo(...a: Parameters<Brain2D['triggerChinScratchDemo']>): ReturnType<Brain2D['triggerChinScratchDemo']> {
    return this.brain.triggerChinScratchDemo(...a);
  }
  public triggerTailPokeDemo(...a: Parameters<Brain2D['triggerTailPokeDemo']>): ReturnType<Brain2D['triggerTailPokeDemo']> {
    return this.brain.triggerTailPokeDemo(...a);
  }
  public onWindowCursor(...a: Parameters<Brain2D['onWindowCursor']>): ReturnType<Brain2D['onWindowCursor']> {
    return this.brain.onWindowCursor(...a);
  }
  public get privacyMode(): Brain2D['privacyMode'] {
    return this.brain.privacyMode;
  }
  public set privacyMode(v: Brain2D['privacyMode']) {
    this.brain.privacyMode = v;
  }
  public get tailKeyMode(): Brain2D['tailKeyMode'] {
    return this.brain.tailKeyMode;
  }
  public set tailKeyMode(v: Brain2D['tailKeyMode']) {
    this.brain.tailKeyMode = v;
  }
}
