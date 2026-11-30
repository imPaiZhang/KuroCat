/**
 * Scene2D — the 2D desk scene (keyboard, mouse, trackpad, drawing tablet, gamepad, treat prop,
 * keycap bubbles & mouse badges, and the per-layout seat/keyboard placement).
 *
 * P1 / B3 ("搬家"): every member below was moved verbatim out of KuroCatEngine (src/catEngine.ts);
 * names are unchanged. Engine state the scene still reads (privacy, skin, treat phase, mouse buttons,
 * desk hop …) is reached through `this.host` (Brain-owned values via `this.host.brain` since P1/B4a);
 * B4b/B7 replace that with BrainFrame / SceneAnchors.
 */
import {
  getKeyboardLayout,
  resolveKeyByVk,
  type KeySpec,
  type KeyboardLayoutId,
} from '../keyboardLayout';
import { macbookFinishes } from '../macbookFinish';
import { paintMacBookLegend } from '../macbookLegend';
import {
  drawClickMark,
  PAD_DEPTH_RATIO,
  PAD_USABLE,
  padCenterDepth,
  padPosition,
  Trackpad,
} from '../trackpad';
import { t } from '../i18n';
import { GAMEPAD_BTN, type GamepadInputState } from '../gamepadTypes';
import { TREAT_FLAVORS } from '../treatTypes';
import type { KeyboardOrientation } from '../tailKeyTypes';
import type { KuroCatEngine, Vec2 } from '../catEngine';
import type { SceneAnchors, ScenePoint } from '../pet/types';
import type { PetRuntime } from '../pet/runtime';
import { PetRuntimeHost } from '../pet/runtime';

export interface KeyBubble {
  id: number;
  label: string;
  isSpace: boolean;
  x: number;
  targetX: number;
  y: number;
  targetY: number;
  rot: number;
  createdAt: number;
  lifetime: number;
}

export interface KeyAnim {
  pressed: boolean;
  pressAmount: number;
  lastHitAt: number;
}

export const KEYBOARD_HIT_HALF_WIDTH_RATIO = 0.54;
export const KEYBOARD_HIT_HALF_HEIGHT_RATIO = 0.56;

const p2 = (x: number, y: number): ScenePoint => ({ space: '2d', p: { x, y } });

export type Scene2DLayer = 'behindAvatar' | 'frontOfAvatar' | 'overlay';

export class Scene2D extends PetRuntimeHost {
  readonly host: KuroCatEngine;

  constructor(host: KuroCatEngine, runtime: PetRuntime) {
    super(runtime);
    this.host = host;
  }

  kbCacheCanvas: HTMLCanvasElement | null = null;
  kbCacheKey = '';
  whiteKeyboard = false;
  readonly pad = new Trackpad(this.clock);
  readonly padWidth = 80;
  get padDepth(): number {
    const layout = getKeyboardLayout(this.keyboardLayout);
    const unitWidth = this.kbWidth / layout.totalUnits;
    const unitDepth = this.kbHeight / layout.totalRows;
    return (this.padWidth * PAD_DEPTH_RATIO * unitDepth) / unitWidth;
  }
  deskWidthScale(y: number): number {
    return 0.995 + (0.08 * y) / this.kbHeight;
  }
  get padCenterX(): number {
    return -(this.kbWidth + this.padWidth) / 2 - 7;
  }
  get padCenterY(): number {
    return padCenterDepth(this.kbHeight, this.padDepth);
  }
  get padShear(): number {
    return (this.padCenterX * 0.08) / this.kbHeight;
  }
  get padTravel(): number {
    return this.pad.pressed || this.host.brain.mouseLeftDown || this.host.brain.mouseRightDown ? 0.8 : 0;
  }
  padOffset(point = this.pad.target) {
    const p = padPosition(
      point,
      this.keyboardOrientation === 'cat',
      this.padWidth * PAD_USABLE,
      this.padDepth * PAD_USABLE,
    );
    return {
      x: p.x * this.deskWidthScale(this.padCenterY + p.y) + this.padShear * p.y,
      y: p.y + this.padTravel,
    };
  }
  padWorldPoint(point = this.pad.target) {
    const p = this.padOffset(point);
    const c = Math.cos(this.kbTiltRad);
    const s = Math.sin(this.kbTiltRad);
    return {
      x: this.mouseBaseX + p.x * c - p.y * s,
      y: this.mouseBaseY + this.host.deskHopY + p.x * s + p.y * c,
    };
  }
  public keyboardLayout: KeyboardLayoutId = '65';
  public keyboardOrientation: KeyboardOrientation = 'cat';
  tailPickerActive = false;
  tailPickerSelection: ReadonlySet<string> | null = null;
  tailPickerHoverId: string | null = null;
  drawTreatStick2D(ctx: CanvasRenderingContext2D): void {
    if (this.host.brain.treatPopScale <= 0.01) return;
    const spec = TREAT_FLAVORS[this.host.brain.treatFlavor];
    const mouth = this.host.getTreatMouth2D();
    const onLeft = this.host.brain.treatTipX < mouth.x - 20;
    const angle = onLeft ? Math.PI - 0.56 : 0.56;
    const rem = Math.max(0.08, Math.min(1, this.host.brain.treatAmount));
    const bodyLen = 28 + rem * 68;
    const isLicking = this.host.brain.treatPhase === 'licking';
    const lickBite = isLicking ? 0.5 + 0.5 * Math.sin(this.host.brain.treatLickPhase) : 0;

    ctx.save();
    ctx.translate(this.host.brain.treatTipX, this.host.brain.treatTipY);
    ctx.scale(this.host.brain.treatPopScale, this.host.brain.treatPopScale);
    ctx.rotate(angle);

    // 1) Organic creamy meat-puree dollop right at the torn spout (x = 0)
    if (this.host.brain.treatAmount > 0.01) {
      const ps = isLicking ? 1.02 + 0.20 * (1 - lickBite) : this.host.brain.treatSqueezing ? 1.14 : 0.86;
      ctx.save();
      ctx.scale(ps, ps);
      ctx.fillStyle = spec.pureeColor;
      ctx.strokeStyle = '#8d6d4f';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(-1.5, 0.4, 7.8, 5.4, -0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Subtle organic meat-paste micro-specks + soft moist highlight
      ctx.fillStyle = spec.pureeSpeck;
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.arc(-3.5, 1.6, 1.1, 0, Math.PI * 2);
      ctx.arc(0.8, -1.2, 0.9, 0, Math.PI * 2);
      ctx.arc(-0.8, 2.2, 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = spec.pureeHighlight;
      ctx.beginPath();
      ctx.ellipse(-3.6, -1.8, 2.8, 1.4, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2) Torn brushed-aluminum foil collar
    const foilGrad = ctx.createLinearGradient(4, -9, 4, 9);
    foilGrad.addColorStop(0.0, '#eef2f6');
    foilGrad.addColorStop(0.5, '#cfd6df');
    foilGrad.addColorStop(1.0, '#adb6c2');
    ctx.fillStyle = foilGrad;
    ctx.strokeStyle = '#5b6472';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.moveTo(4, -4.8);
    ctx.lineTo(13, -9.2);
    ctx.lineTo(13, 9.2);
    ctx.lineTo(4, 4.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 3) Refined Japanese matte-satin Churu sachet (creamy pearl-ivory upper half + muted gourmet lower flavor half!)
    const tracePouch = () => {
      ctx.beginPath();
      ctx.moveTo(13, -10.2);
      ctx.lineTo(13 + bodyLen, -12.0);
      ctx.lineTo(13 + bodyLen, 12.0);
      ctx.lineTo(13, 10.2);
      ctx.closePath();
    };
    ctx.save();
    tracePouch();
    ctx.clip();

    // Matte ivory base
    ctx.fillStyle = spec.pouchBase;
    ctx.fillRect(12, -14, bodyLen + 4, 28);

    // Subtle pastel flavor collar near nozzle
    ctx.fillStyle = spec.tubePrimary;
    ctx.fillRect(12, -13, 8, 26);

    // Muted gourmet flavor lower half (tail side)
    const splitX = 13 + bodyLen * 0.46;
    const flavorGrad = ctx.createLinearGradient(splitX, -12, splitX, 12);
    flavorGrad.addColorStop(0.0, spec.tubeLight);
    flavorGrad.addColorStop(0.36, spec.tubePrimary);
    flavorGrad.addColorStop(1.0, spec.tubeDark);
    ctx.fillStyle = flavorGrad;
    ctx.fillRect(splitX, -14, bodyLen, 28);

    // Brushed champagne-gold hairline divider & label pill
    ctx.fillStyle = spec.stripeColor;
    ctx.fillRect(splitX - 2.2, -14, 2.6, 28);
    ctx.fillRect(19.5, -14, 1.8, 28);

    if (bodyLen > 42) {
      // Minimal flavor pill on the creamy ivory half
      const pillCx = (21 + splitX - 2) * 0.5;
      ctx.fillStyle = spec.tubePrimary;
      this.host.roundRect(ctx, pillCx - 11, -5.2, 22, 10.4, 5.0);
      ctx.fill();
      ctx.fillStyle = '#fffaf2';
      ctx.font = '700 6.4px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(spec.shortName.slice(0, 2), pillCx, 0.3);
    }

    // Subtle satin foil highlight & flat heat-seal borders along top/bottom
    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.fillRect(13, -7.8, bodyLen, 3.0);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.10)';
    ctx.fillRect(13, 6.2, bodyLen, 5.8);
    ctx.restore();

    tracePouch();
    ctx.strokeStyle = '#3d3938';
    ctx.lineWidth = 1.45;
    ctx.stroke();

    // 4) Ribbed metallic heat-seal / rolled silver foil tail!
    const rollW = 7.5 + (1 - rem) * 5.2;
    const crimpGrad = ctx.createLinearGradient(12 + bodyLen, -13, 12 + bodyLen, 13);
    crimpGrad.addColorStop(0.0, '#e8ecf2');
    crimpGrad.addColorStop(0.5, '#cbd2dc');
    crimpGrad.addColorStop(1.0, '#9fa8b6');
    ctx.fillStyle = crimpGrad;
    ctx.strokeStyle = '#4f5765';
    ctx.lineWidth = 1.35;
    this.host.roundRect(ctx, 12.5 + bodyLen, -13.2, rollW, 26.4, 3.2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(72, 80, 94, 0.35)';
    ctx.lineWidth = 0.9;
    for (let gy = -9; gy <= 9; gy += 3.6) {
      ctx.beginPath();
      ctx.moveTo(14.0 + bodyLen, gy);
      ctx.lineTo(11.0 + bodyLen + rollW, gy);
      ctx.stroke();
    }

    ctx.restore();
  }

  getTailTargetPoint(spec: KeySpec): Vec2 {
    if (spec.id === 'space') {
      const isCatFacing = this.keyboardOrientation === 'cat';
      const spaceU = isCatFacing
        ? spec.uStart + spec.uWidth * 0.24
        : spec.uStart + spec.uWidth * 0.76;
      const rY = spec.rowY ?? spec.row;
      return this.clampToKeyboardSurface(this.projectKeyboardPoint(spaceU, rY + 0.50));
    }
    return this.clampToKeyboardSurface(this.getKeyWorldCenter(spec));
  }

  // Dynamic logical proportions (65% compact = 420x440; 108-key full-size = 540x456)
  logicalW = 420;
  logicalH = 440;
  catCenterX = 196;
  catTopY = 82;
  catBaseY = 308;
  readonly catHeight = 226;

  // Mechanical keyboard deck below the sitting cat
  kbCenterX = 214;
  kbCenterY = 353;
  kbWidth = 266;
  kbHeight = 74;
  kbTiltRad = (3.4 * Math.PI) / 180;

  // True-scale white oval mouse / optional drawing tablet to the left of keyboard + optional 2D Pro Gamepad
  mouseVisible = true;
  tabletActive = false;
  gamepadActive = false;
  gpTarget: GamepadInputState = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, buttons: 0 };
  gpSmLx = 0;
  gpSmLy = 0;
  gpSmRx = 0;
  gpSmRy = 0;
  gpSmLt = 0;
  gpSmRt = 0;
  gpBtnAnim = new Float32Array(12);
  gpLastButtons = 0;
  gpLastLtActive = false;
  gpLastRtActive = false;
  gpLastInputAt = -10000;
  gpInputLive = false;
  gpBounce = 0;
  gpTapL = 0;
  gpTapR = 0;
  gpClock = 0;
  tabletPenX = 0;
  tabletPenY = 0;
  tabletTargetPenX = 0;
  tabletTargetPenY = 0;
  tabletStrokes: Array<{ u: number; v: number; at: number; breakLine: boolean }> = [];
  tabletWasDrawing = false;
  mouseBaseX = 54;
  mouseBaseY = 334;
  mouseOffsetX = 0;
  mouseOffsetY = 0;
  mouseTargetOffsetX = 0;
  mouseTargetOffsetY = 0;
  mouseLeftPress = 0;
  mouseRightPress = 0;
  mouseMiddlePress = 0;
  mouseScrollFlash = 0;
  mouseBadges: Array<{
    id: number;
    label: string;
    color: string;
    x: number;
    y: number;
    createdAt: number;
    lifetime: number;
  }> = [];

  kbBounce = 0;

  // Keys & bubbles
  keyAnims = new Map<string, KeyAnim>();
  bubbles: KeyBubble[] = [];
  nextBubbleId = 1;
  getMouseButtonColors(): { left: string; right: string; middle: string } {
    const primary = this.host.customSkin
      ? this.host.customSkin.accentColor
      : this.host.catBreed === 'dafeiyu'
        ? '#5cc8ff'
        : this.host.catBreed === 'ragdoll'
          ? '#7ac7ff'
          : '#d4f044';
    const scroll = this.host.customSkin
      ? this.host.customSkin.accentSideColor
      : this.host.catBreed === 'dafeiyu'
        ? '#2563eb'
        : this.host.catBreed === 'ragdoll'
          ? '#4690d8'
          : '#92ba12';

    // Pick a high-contrast complementary color for RMB so Left vs Right click are unmistakable on every skin
    const isWarmAccent = /^#(f[a-f0-9][89a-c]|ff[789a-c]|e[89a-f][789a])/i.test(primary);
    const rightColor = isWarmAccent ? '#58c7ff' : '#ff7b3b';
    return { left: primary, right: rightColor, middle: scroll };
  }

  spawnMouseBadge(button: 'left' | 'right' | 'middle', now: number): void {
    if (this.pad.enabled && !this.tabletActive) return;
    if (!this.host.showKeyBubbles) return;
    const colors = this.getMouseButtonColors();
    const label = button === 'left' ? 'LMB' : button === 'right' ? 'RMB' : 'MMB';
    const color = button === 'left' ? colors.left : button === 'right' ? colors.right : colors.middle;
    const mx = this.mouseBaseX + this.mouseOffsetX;
    const my = this.mouseBaseY + this.mouseOffsetY;
    // Mouse stays cat-facing in both keyboard orientations (#92): LMB = inner/+X, RMB = outer/-X
    const sideShift = button === 'left' ? 10 : button === 'right' ? -10 : 0;

    if (this.mouseBadges.length >= 2) {
      this.mouseBadges.shift();
    }
    this.mouseBadges.push({
      id: this.nextBubbleId++,
      label,
      color,
      x: Math.max(24, mx + sideShift),
      y: my - 30,
      createdAt: now,
      lifetime: 560,
    });
  }

  projectKeyboardPoint(uCol: number, rowPos: number): Vec2 {
    const layout = getKeyboardLayout(this.keyboardLayout);
    const isCatFacing = this.keyboardOrientation === 'cat';
    const screenU = isCatFacing ? layout.totalUnits - uCol : uCol;
    const screenRow = isCatFacing ? layout.totalRows - rowPos : rowPos;

    const padX = 7;
    const padY = 6;
    const innerW = this.kbWidth - padX * 2;
    const innerH = this.kbHeight - padY * 2;
    const localX = -innerW / 2 + (screenU / layout.totalUnits) * innerW;
    const localY = -innerH / 2 + (screenRow / layout.totalRows) * innerH;

    const depthFactor = 0.94 + (screenRow / layout.totalRows) * 0.09;
    const px = localX * depthFactor;
    const py = localY;

    const cos = Math.cos(this.kbTiltRad);
    const sin = Math.sin(this.kbTiltRad);
    return {
      x: this.kbCenterX + px * cos - py * sin,
      y: this.kbCenterY + px * sin + py * cos,
    };
  }

  getKeyWorldCenter(spec: KeySpec): Vec2 {
    const layout = getKeyboardLayout(this.keyboardLayout);
    const isCatFacing = this.keyboardOrientation === 'cat';
    const uClamped = Math.max(0.65, Math.min(layout.totalUnits - 0.65, spec.uStart + spec.uWidth * 0.5));
    const rY = spec.rowY ?? spec.row;
    const rSpan = spec.rowSpan ?? 1;
    let rowPos = rY + rSpan * 0.5;
    if (isCatFacing && rY <= 0.1) {
      rowPos = rY + 0.68;
    } else if (!isCatFacing && rY + rSpan >= layout.totalRows - 0.1) {
      rowPos = rY + rSpan - (rSpan < 1 ? rSpan / 2 : 0.68);
    }
    return this.projectKeyboardPoint(uClamped, rowPos);
  }

  clampToKeyboardSurface(pt: Vec2): Vec2 {
    // Transform into keyboard-local space and clamp so the plump paw pad NEVER extends past the keyboard bezel!
    const dx = pt.x - this.kbCenterX;
    const dy = pt.y - this.kbCenterY;
    const cos = Math.cos(-this.kbTiltRad);
    const sin = Math.sin(-this.kbTiltRad);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;

    const maxX = this.kbWidth * 0.5 - 15;
    const minY = -this.kbHeight * 0.5 + 8;
    const maxY = this.kbHeight * 0.5 - 14;
    const cx = Math.max(-maxX, Math.min(maxX, lx));
    const cy = Math.max(minY, Math.min(maxY, ly));

    const rcos = Math.cos(this.kbTiltRad);
    const rsin = Math.sin(this.kbTiltRad);
    return {
      x: this.kbCenterX + cx * rcos - cy * rsin,
      y: this.kbCenterY + cx * rsin + cy * rcos,
    };
  }

  spawnBubble(label: string, isSpace: boolean, keyX: number, now: number): void {
    if (this.bubbles.length >= 6) {
      this.bubbles.shift();
    }
    const minX = this.keyboardLayout === '108' ? 145 : this.keyboardLayout === '98' ? 136 : 125;
    const maxX = this.logicalW - 105;
    const baseX = Math.max(minX, Math.min(maxX, keyX * 0.45 + this.kbCenterX * 0.55));
    const staggerY = 258 + ((this.nextBubbleId % 3) - 1) * 10 + (this.rng.next() - 0.5) * 6;
    this.bubbles.push({
      id: this.nextBubbleId++,
      label,
      isSpace,
      x: baseX,
      targetX: baseX,
      y: 292,
      targetY: staggerY,
      rot: ((this.rng.next() - 0.5) * 4.5 * Math.PI) / 180,
      createdAt: now,
      lifetime: 940,
    });
    this.layoutBubbles();
  }

  layoutBubbles(): void {
    const count = this.bubbles.length;
    if (count === 0) return;

    const widths = this.bubbles.map((b) => (b.isSpace ? 40 : Math.max(25, b.label.length * 7.5 + 14)));
    const gap = 3.5;
    const totalW = widths.reduce((a, b) => a + b, 0) + gap * (count - 1);
    const anchor = this.kbCenterX + 12;
    const leftBound = this.keyboardLayout === '108' ? 140 : this.keyboardLayout === '98' ? 133 : 126;
    const rightBound = this.logicalW - 82;
    let cursor = Math.max(leftBound, Math.min(rightBound - totalW, anchor - totalW * 0.5));

    for (let i = 0; i < count; i++) {
      const w = widths[i];
      this.bubbles[i].targetX = cursor + w * 0.5;
      cursor += w + gap;
    }
  }

  // ---- Simulation update ----

  getTablet2DMetrics(): {
    cx: number;
    cy: number;
    w: number;
    h: number;
    tilt: number;
    padLeft: number;
    padTop: number;
    padW: number;
    padH: number;
    nibX: number;
    nibY: number;
  } {
    const cx = this.keyboardLayout === '108' ? 48 : this.keyboardLayout === '98' ? 46 : 48;
    const cy = this.mouseBaseY + this.host.deskHopY * 1.35 + 4;
    const w = 68;
    const h = 50;
    const tilt = -0.055;
    const padLeft = -16;
    const padTop = -19;
    const padW = 46;
    const padH = 38;
    const localNibX = padLeft + padW * 0.5 + this.tabletPenX * (padW * 0.39);
    const localNibY = padTop + padH * 0.5 + this.tabletPenY * (padH * 0.37);
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    return {
      cx,
      cy,
      w,
      h,
      tilt,
      padLeft,
      padTop,
      padW,
      padH,
      nibX: cx + localNibX * c - localNibY * s,
      nibY: cy + localNibX * s + localNibY * c,
    };
  }

  drawDrawingTablet(ctx: CanvasRenderingContext2D): void {
    const tm = this.getTablet2DMetrics();
    const colors = this.getMouseButtonColors();
    const now = this.clock.now();
    const lPress = this.mouseLeftPress;
    const rPress = this.mouseRightPress;

    ctx.save();
    ctx.translate(tm.cx, tm.cy);
    ctx.rotate(tm.tilt);

    // Grounded 3D base rim / soft shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    this.host.roundRect(ctx, -tm.w * 0.5 + 1.5, -tm.h * 0.5 + 3.2, tm.w, tm.h, 7);
    ctx.fill();

    // Matte-charcoal tablet chassis
    const bodyGrad = ctx.createLinearGradient(0, -tm.h * 0.5, 0, tm.h * 0.5);
    bodyGrad.addColorStop(0.0, '#2c303b');
    bodyGrad.addColorStop(1.0, '#1e212a');
    ctx.fillStyle = bodyGrad;
    this.host.roundRect(ctx, -tm.w * 0.5, -tm.h * 0.5, tm.w, tm.h, 6.5);
    ctx.fill();

    // Left bezel: tiny LED status indicator + 4 express keys (matching classic Wacom/Huion layout!)
    const ledOn = Math.max(lPress, rPress * 0.6) > 0.1;
    ctx.fillStyle = ledOn ? colors.left : '#535b6e';
    this.host.roundRect(ctx, -tm.w * 0.5 + 4.5, -tm.h * 0.5 + 5.0, 8.5, 2.6, 1.3);
    ctx.fill();

    for (let i = 0; i < 4; i++) {
      const ky = -13.5 + i * 8.6;
      ctx.fillStyle = '#484f60';
      this.host.roundRect(ctx, -tm.w * 0.5 + 4.5, ky, 8.5, 6.2, 1.8);
      ctx.fill();
      ctx.strokeStyle = 'rgba(18, 20, 26, 0.72)';
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }

    // Active satin-slate drawing surface
    ctx.fillStyle = '#363c4b';
    this.host.roundRect(ctx, tm.padLeft, tm.padTop, tm.padW, tm.padH, 3.6);
    ctx.fill();

    // Subtle corner crop marks inside active drawing area
    ctx.save();
    this.host.roundRect(ctx, tm.padLeft, tm.padTop, tm.padW, tm.padH, 3.6);
    ctx.clip();

    ctx.strokeStyle = 'rgba(218, 226, 245, 0.36)';
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    const inset = 3.2;
    const tick = 4.2;
    const x0 = tm.padLeft + inset;
    const y0 = tm.padTop + inset;
    const x1 = tm.padLeft + tm.padW - inset;
    const y1 = tm.padTop + tm.padH - inset;
    for (const [cx, cy, sx, sy] of [
      [x0, y0, 1, 1],
      [x1, y0, -1, 1],
      [x0, y1, 1, -1],
      [x1, y1, -1, -1],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * tick, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + sy * tick);
      ctx.stroke();
    }

    // Live fading glowing strokes drawn while pen nib presses down
    if (this.tabletStrokes.length > 1) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < this.tabletStrokes.length; i++) {
        const p0 = this.tabletStrokes[i - 1];
        const p1 = this.tabletStrokes[i];
        if (p1.breakLine) continue;
        const alpha = Math.max(0, 1 - (now - p1.at) / 1350);
        if (alpha <= 0.01) continue;
        const sx0 = tm.padLeft + p0.u * tm.padW;
        const sy0 = tm.padTop + p0.v * tm.padH;
        const sx1 = tm.padLeft + p1.u * tm.padW;
        const sy1 = tm.padTop + p1.v * tm.padH;
        ctx.globalAlpha = alpha * 0.38;
        ctx.strokeStyle = colors.left;
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.moveTo(sx0, sy0);
        ctx.lineTo(sx1, sy1);
        ctx.stroke();

        ctx.globalAlpha = alpha * 0.96;
        ctx.strokeStyle = colors.left;
        ctx.lineWidth = 1.85;
        ctx.beginPath();
        ctx.moveTo(sx0, sy0);
        ctx.lineTo(sx1, sy1);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // Crisp outer rim stroke
    ctx.strokeStyle = '#15171d';
    ctx.lineWidth = 1.55;
    this.host.roundRect(ctx, -tm.w * 0.5, -tm.h * 0.5, tm.w, tm.h, 6.5);
    ctx.stroke();

    ctx.restore();
  }

  getGamepad2DAnchor(): { cx: number; cy: number; scaleX: number; scaleY: number } {
    const baseScale = 1.12;
    const sq = this.gpBounce * 0.048;
    return {
      cx: this.catCenterX,
      cy: this.kbCenterY - 8 + this.host.deskHopY * 0.45 + sq * 4.5,
      scaleX: baseScale * (1 + sq * 0.32),
      scaleY: baseScale * (1 - sq * 0.65),
    };
  }

  /**
   * Plan A 2D 3-limb coordination solver (1:1 parity with 3D `gamepadLimbTargets`):
   * - Screen-RIGHT paw (`right`, cat's LEFT hand): Left Stick cap / D-Pad arms / LB·LT
   * - Screen-LEFT paw (`left`, cat's RIGHT hand): exact ABXY button(s) / Right Stick cap / RB·RT
   * - Signature 2D Cat Tail (`tail`, 3rd hand!): whips onto LT/LB, RT/RB, D-Pad (when Left Stick busy),
   *   Right Stick (when ABXY busy), or START/BACK!
   */
  computeGamepad2DLimbs(): {
    left: { x: number; y: number };
    right: { x: number; y: number };
    tail: { x: number; y: number } | null;
    tailKey: string;
  } {
    const a = this.getGamepad2DAnchor();
    const toScreen = (px: number, py: number) => ({
      x: a.cx - px * a.scaleX,
      y: a.cy - py * a.scaleY,
    });

    const btns = this.gpTarget.buttons;
    const lsActive = Math.hypot(this.gpSmLx, this.gpSmLy) > 0.05;
    const rsActive = Math.hypot(this.gpSmRx, this.gpSmRy) > 0.05;
    const dpadBits = btns & (GAMEPAD_BTN.UP | GAMEPAD_BTN.DOWN | GAMEPAD_BTN.LEFT | GAMEPAD_BTN.RIGHT);
    const dpadActive = dpadBits !== 0;
    const abxyBits = btns & (GAMEPAD_BTN.A | GAMEPAD_BTN.B | GAMEPAD_BTN.X | GAMEPAD_BTN.Y);
    const abxyActive = abxyBits !== 0;
    const lbActive = (btns & GAMEPAD_BTN.LB) !== 0;
    const rbActive = (btns & GAMEPAD_BTN.RB) !== 0;
    const ltActive = this.gpSmLt > 0.08;
    const rtActive = this.gpSmRt > 0.08;
    const menuBits = btns & (GAMEPAD_BTN.START | GAMEPAD_BTN.BACK);

    const dpadPt = () => {
      let dx = 0;
      let dy = 0;
      let n = 0;
      if (btns & GAMEPAD_BTN.UP) { dy -= 7.2; n++; }
      if (btns & GAMEPAD_BTN.DOWN) { dy += 7.2; n++; }
      if (btns & GAMEPAD_BTN.LEFT) { dx -= 7.2; n++; }
      if (btns & GAMEPAD_BTN.RIGHT) { dx += 7.2; n++; }
      if (n > 0) { dx /= n; dy /= n; }
      return toScreen(-19 + dx, 13 + dy);
    };

    const abxyPt = () => {
      let dx = 0;
      let dy = 0;
      let n = 0;
      if (btns & GAMEPAD_BTN.A) { dy += 10.5; n++; }
      if (btns & GAMEPAD_BTN.B) { dx += 10.5; n++; }
      if (btns & GAMEPAD_BTN.X) { dx -= 10.5; n++; }
      if (btns & GAMEPAD_BTN.Y) { dy -= 10.5; n++; }
      if (n > 0) { dx /= n; dy /= n; }
      return toScreen(37 + dx, -5 + dy);
    };

    const lsPt = () => toScreen(-37 + this.gpSmLx * 6.8, -5 - this.gpSmLy * 6.8);
    const rsPt = () => toScreen(19 + this.gpSmRx * 6.8, 13 - this.gpSmRy * 6.8);

    // 1) Screen-RIGHT paw (cat's LEFT hand): Left Stick -> D-Pad -> LB/LT -> ready poise
    let right: { x: number; y: number };
    let rightBusyOnFace = false;
    if (lsActive) {
      right = lsPt();
      rightBusyOnFace = true;
    } else if (dpadActive) {
      const p = dpadPt();
      right = { x: p.x, y: p.y - Math.sin(this.gpTapR * Math.PI) * 7.5 };
      rightBusyOnFace = true;
    } else if (lbActive || ltActive) {
      const aimLt = ltActive && !lbActive;
      const p = toScreen(-38, aimLt ? -40.5 : -34.5);
      right = { x: p.x, y: p.y - Math.sin(this.gpTapR * Math.PI) * 5.5 };
    } else {
      right = toScreen(-44, 14);
    }

    // 2) Screen-LEFT paw (cat's RIGHT hand): ABXY -> Right Stick -> stacked RB/RT -> ready poise
    let left: { x: number; y: number };
    let leftBusyOnFace = false;
    if (abxyActive) {
      const p = abxyPt();
      left = { x: p.x, y: p.y - Math.sin(this.gpTapL * Math.PI) * 8.5 };
      leftBusyOnFace = true;
    } else if (rsActive) {
      left = rsPt();
      leftBusyOnFace = true;
    } else if (rbActive || rtActive) {
      const aimRt = rtActive && !rbActive;
      const p = toScreen(38, aimRt ? -40.5 : -34.5);
      left = { x: p.x, y: p.y - Math.sin(this.gpTapL * Math.PI) * 5.5 };
    } else {
      left = toScreen(44, 14);
    }

    // 3) Signature KuroCat 2D Tail (3rd hand!): whips onto any 3rd+ simultaneous control!
    let tail: { x: number; y: number } | null = null;
    let tailKey = '';
    if ((ltActive || lbActive) && (rightBusyOnFace || leftBusyOnFace)) {
      tail = toScreen(-38, ltActive ? -40.5 : -34.5);
      tailKey = ltActive ? 'LT' : 'LB';
    } else if ((rtActive || rbActive) && leftBusyOnFace) {
      tail = toScreen(38, rtActive ? -40.5 : -34.5);
      tailKey = rtActive ? 'RT' : 'RB';
    } else if (dpadActive && lsActive) {
      tail = dpadPt();
      tailKey = `DPAD_${dpadBits}`;
    } else if (rsActive && abxyActive) {
      tail = rsPt();
      tailKey = 'RS';
    } else if (menuBits !== 0) {
      const isStart = (menuBits & GAMEPAD_BTN.START) !== 0;
      tail = toScreen(isStart ? 14 : -14, -11);
      tailKey = isStart ? 'START' : 'BACK';
    }

    return { left, right, tail, tailKey };
  }

  traceGamepad2DPath(ctx: CanvasRenderingContext2D, sx: number, sy: number): void {
    ctx.beginPath();
    ctx.moveTo(0, -34 * sy);
    ctx.bezierCurveTo(18 * sx, -34 * sy, 31 * sx, -38 * sy, 46 * sx, -35 * sy);
    ctx.bezierCurveTo(60 * sx, -31 * sy, 68 * sx, -16 * sy, 71 * sx, 5 * sy);
    ctx.bezierCurveTo(75 * sx, 25 * sy, 73 * sx, 46 * sy, 59 * sx, 50 * sy);
    ctx.bezierCurveTo(47 * sx, 54 * sy, 39 * sx, 44 * sy, 33 * sx, 29 * sy);
    ctx.bezierCurveTo(27 * sx, 19 * sy, 16 * sx, 18 * sy, 0, 18 * sy);
    ctx.bezierCurveTo(-16 * sx, 18 * sy, -27 * sx, 19 * sy, -33 * sx, 29 * sy);
    ctx.bezierCurveTo(-39 * sx, 44 * sy, -47 * sx, 54 * sy, -59 * sx, 50 * sy);
    ctx.bezierCurveTo(-73 * sx, 46 * sy, -75 * sx, 25 * sy, -71 * sx, 5 * sy);
    ctx.bezierCurveTo(-68 * sx, -16 * sy, -60 * sx, -31 * sy, -46 * sx, -35 * sy);
    ctx.bezierCurveTo(-31 * sx, -38 * sy, -18 * sx, -34 * sy, 0, -34 * sy);
    ctx.closePath();
  }

  drawGamepad2D(ctx: CanvasRenderingContext2D, peekP: number): void {
    const anchor = this.getGamepad2DAnchor();
    const colors = this.getMouseButtonColors();
    const accent = colors.left;
    const triggerCol = colors.right;

    ctx.save();
    if (peekP > 0.01) {
      ctx.globalAlpha = Math.max(0, 1 - peekP * 1.35);
      ctx.translate(0, peekP * 54);
    }

    // Soft grounded desk shadow under flat-on-desk oversized controller
    if (!this.host.chromaKeyBg) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.beginPath();
      ctx.ellipse(anchor.cx, anchor.cy + 44 * anchor.scaleY, 82 * anchor.scaleX, 13 * anchor.scaleY, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.translate(anchor.cx, anchor.cy);
    ctx.scale(anchor.scaleX, anchor.scaleY);
    // Rotate 180° so handles face UP toward the cat's sitting tummy and LB/RB/LT/RT face outward toward the viewer!
    ctx.rotate(Math.PI);

    // 1) Authentic Xbox Stacked Shoulders: Lower Curved Triggers (LT/RT, Orange) directly beneath
    //    Upper Curved Bumpers (LB/RB, Cyan) — clean authentic hardware at rest, glowing callouts on press!
    const bumperActiveCol = '#22d3ee';
    const triggerActiveCol = '#ff6b2b';
    const drawTrigger = (side: -1 | 1, amt: number) => {
      const active = amt > 0.08;
      ctx.save();
      ctx.translate(side * 38, -41.5 + amt * 4.0);
      ctx.rotate(side * 0.14);
      ctx.fillStyle = active ? triggerActiveCol : '#202634';
      this.host.roundRect(ctx, -11.5, -6.0, 23, 12.0, 5.2);
      ctx.fill();
      ctx.strokeStyle = active ? '#ffedd5' : '#13161e';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    };
    drawTrigger(-1, this.gpSmLt);
    drawTrigger(1, this.gpSmRt);

    // 2) Upper Curved Shoulder Bumpers (LB / RB) hugging the white faceplate shoulder curve
    const drawBumper = (side: -1 | 1, amt: number) => {
      const active = amt > 0.08;
      ctx.save();
      ctx.translate(side * 38, -35.2 + amt * 3.0);
      ctx.rotate(side * 0.14);
      ctx.fillStyle = active ? bumperActiveCol : '#343c4e';
      this.host.roundRect(ctx, -16.5, -5.2, 33, 10.4, 4.8);
      ctx.fill();
      ctx.strokeStyle = active ? '#e0f2fe' : '#141720';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    };
    drawBumper(-1, this.gpBtnAnim[4]);
    drawBumper(1, this.gpBtnAnim[5]);

    // Centered USB-C charging port notch
    ctx.fillStyle = '#141822';
    this.host.roundRect(ctx, -6, -37.2, 12, 3.6, 1.5);
    ctx.fill();

    // Suppress unused variable warning for triggerCol
    void triggerCol;

    // 3) Lower Charcoal Chassis Depth Rim (offset -4.5 in rotated space -> drops DOWNWARD on screen!)
    ctx.save();
    ctx.translate(0, -4.5);
    this.traceGamepad2DPath(ctx, 1.0, 1.0);
    ctx.fillStyle = '#232834';
    ctx.fill();
    ctx.strokeStyle = '#13161e';
    ctx.lineWidth = 2.0;
    ctx.stroke();
    ctx.restore();

    // 4) Upper Warm Studio Ivory Faceplate (top-to-bottom lighting gradient matching upright screen space!)
    this.traceGamepad2DPath(ctx, 0.965, 0.955);
    const faceGrad = ctx.createLinearGradient(0, 48, 0, -36);
    faceGrad.addColorStop(0, '#faf9f4');
    faceGrad.addColorStop(0.55, '#f2f0e8');
    faceGrad.addColorStop(1, '#dedbd0');
    ctx.fillStyle = faceGrad;
    ctx.fill();
    ctx.strokeStyle = '#181c26';
    ctx.lineWidth = 1.85;
    ctx.stroke();

    // 5) Charcoal Side Grip Inlays on Outer Handles
    for (const s of [-1, 1] as const) {
      ctx.save();
      ctx.translate(s * 57, 23);
      ctx.rotate(s * -0.22);
      ctx.fillStyle = '#2d3240';
      this.host.roundRect(ctx, -6.5, -15, 13, 30, 6);
      ctx.fill();
      ctx.restore();
    }

    // 6) Center Glowing KuroCat Home LED + BACK / START Mini Pills
    const anyBtn = Math.max(...this.gpBtnAnim);
    ctx.fillStyle = '#252a36';
    ctx.beginPath();
    ctx.arc(0, -11, 6.2, 0, Math.PI * 2);
    ctx.fill();
    const ledGlow = 0.72 + 0.16 * Math.sin(this.gpClock * 3.4) + anyBtn * 0.25;
    ctx.save();
    ctx.globalAlpha = Math.min(1, ledGlow);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, -11, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const drawMiniBtn = (x: number, amt: number) => {
      ctx.fillStyle = amt > 0.08 ? accent : '#343a4b';
      this.host.roundRect(ctx, x - 4.5, -13 + amt * 1.2, 9, 4.2, 2.0);
      ctx.fill();
    };
    drawMiniBtn(-14, this.gpBtnAnim[11]);
    drawMiniBtn(14, this.gpBtnAnim[10]);

    // 7) Left & Right Concave Analog Thumbsticks
    const drawStick = (cx: number, cy: number, sx: number, sy: number) => {
      const mag = Math.min(1, Math.hypot(sx, sy));
      // Recessed well + silver bezel ring
      ctx.fillStyle = '#1c202a';
      ctx.beginPath();
      ctx.arc(cx, cy, 13.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#9aa4b8';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Sliding thumb cap
      const kx = cx + sx * 6.8;
      const ky = cy - sy * 6.8;
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.arc(kx + 1.0, ky + 2.0, 10.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#2c3240';
      ctx.beginPath();
      ctx.arc(kx, ky, 10.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = mag > 0.12 ? accent : '#5a647a';
      ctx.lineWidth = mag > 0.12 ? 2.1 : 1.5;
      ctx.stroke();

      ctx.fillStyle = '#202531';
      ctx.beginPath();
      ctx.arc(kx, ky, 6.2, 0, Math.PI * 2);
      ctx.fill();
    };
    drawStick(-37, -5, this.gpSmLx, this.gpSmLy);
    drawStick(19, 13, this.gpSmRx, this.gpSmRy);

    // 8) 4-Way Cross D-Pad (Lower Left)
    const dpx = -19;
    const dpy = 13;
    ctx.fillStyle = '#d8d5cb';
    ctx.beginPath();
    ctx.arc(dpx, dpy, 12.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#262b38';
    this.host.roundRect(ctx, dpx - 4.2, dpy - 11.2, 8.4, 22.4, 2.4);
    ctx.fill();
    this.host.roundRect(ctx, dpx - 11.2, dpy - 4.2, 22.4, 8.4, 2.4);
    ctx.fill();
    // Active D-pad directional highlights
    const drawDpadGlow = (x: number, y: number, w: number, h: number, amt: number) => {
      if (amt <= 0.05) return;
      ctx.save();
      ctx.globalAlpha = Math.min(1, amt * 0.95);
      ctx.fillStyle = accent;
      this.host.roundRect(ctx, x, y, w, h, 2.0);
      ctx.fill();
      ctx.restore();
    };
    drawDpadGlow(dpx - 3.6, dpy - 10.6, 7.2, 7.2, this.gpBtnAnim[6]); // UP
    drawDpadGlow(dpx - 3.6, dpy + 3.4, 7.2, 7.2, this.gpBtnAnim[7]); // DOWN
    drawDpadGlow(dpx - 10.6, dpy - 3.6, 7.2, 7.2, this.gpBtnAnim[8]); // LEFT
    drawDpadGlow(dpx + 3.4, dpy - 3.6, 7.2, 7.2, this.gpBtnAnim[9]); // RIGHT

    // 9) Diamond Colorful ABXY Face Buttons (Upper Right)
    const abx = 37;
    const aby = -5;
    const abxy: Array<{ idx: number; ch: string; dx: number; dy: number; bg: string; fg: string }> = [
      { idx: 0, ch: 'A', dx: 0, dy: 10.5, bg: '#22c55e', fg: '#ffffff' },
      { idx: 1, ch: 'B', dx: 10.5, dy: 0, bg: '#ef4444', fg: '#ffffff' },
      { idx: 2, ch: 'X', dx: -10.5, dy: 0, bg: '#3b82f6', fg: '#ffffff' },
      { idx: 3, ch: 'Y', dx: 0, dy: -10.5, bg: '#facc15', fg: '#1e222d' },
    ];
    for (const b of abxy) {
      const amt = this.gpBtnAnim[b.idx];
      const bx = abx + b.dx;
      const by = aby + b.dy + amt * 1.4;
      if (amt > 0.08) {
        ctx.save();
        ctx.globalAlpha = amt * 0.55;
        ctx.fillStyle = b.bg;
        ctx.beginPath();
        ctx.arc(bx, by, 7.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#242936';
      ctx.beginPath();
      ctx.arc(bx, by + 0.8, 5.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = b.bg;
      ctx.beginPath();
      ctx.arc(bx, by, 4.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '900 6.8px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = b.fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.ch, bx, by + 0.4);
    }

    // 10) Crisp Glowing Active Shoulder Callout Pills (drawn along front apron, never hidden by paws!)
    const drawShoulderCallout = (
      x: number,
      y: number,
      label: 'LB' | 'RB' | 'LT' | 'RT',
      isTrigger: boolean,
      amt: number,
    ) => {
      if (amt <= 0.08) return;
      const pop = Math.min(1, (amt - 0.08) / 0.25);
      ctx.save();
      ctx.translate(x, y - pop * 3.5);
      ctx.rotate(Math.PI); // Viewer-upright!
      const sc = 0.85 + 0.18 * pop;
      ctx.scale(sc, sc);
      ctx.globalAlpha = pop;
      const pw = isTrigger ? 26 : 24;
      const ph = isTrigger ? 14 : 12.5;
      ctx.fillStyle = isTrigger ? '#7c2d12' : '#0c4a6e';
      this.host.roundRect(ctx, -pw / 2 - 1.4, -ph / 2 - 1.4, pw + 2.8, ph + 2.8, 6.2);
      ctx.fill();
      ctx.fillStyle = isTrigger ? '#ff6b2b' : '#22d3ee';
      this.host.roundRect(ctx, -pw / 2, -ph / 2, pw, ph, 5.2);
      ctx.fill();
      ctx.strokeStyle = isTrigger ? '#ffedd5' : '#e0f2fe';
      ctx.lineWidth = 1.0;
      ctx.stroke();
      ctx.font = '900 7.8px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = isTrigger ? '#ffffff' : '#082f49';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, isTrigger ? -1.4 : 0.4);
      if (isTrigger) {
        const bw = pw - 6;
        ctx.fillStyle = 'rgba(67, 20, 7, 0.72)';
        this.host.roundRect(ctx, -bw / 2, 3.2, bw, 2.2, 1.1);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        this.host.roundRect(ctx, -bw / 2, 3.2, Math.max(2.2, bw * Math.min(1, amt)), 2.2, 1.1);
        ctx.fill();
      }
      ctx.restore();
    };
    const leftBoth = this.gpBtnAnim[4] > 0.08 && this.gpSmLt > 0.08;
    const rightBoth = this.gpBtnAnim[5] > 0.08 && this.gpSmRt > 0.08;
    drawShoulderCallout(-38, leftBoth ? -45 : -53, 'LB', false, this.gpBtnAnim[4]);
    drawShoulderCallout(-38, leftBoth ? -60.5 : -55, 'LT', true, this.gpSmLt);
    drawShoulderCallout(38, rightBoth ? -45 : -53, 'RB', false, this.gpBtnAnim[5]);
    drawShoulderCallout(38, rightBoth ? -60.5 : -55, 'RT', true, this.gpSmRt);

    ctx.restore();
  }

  drawPadClick(ctx: CanvasRenderingContext2D): void {
    const mark = this.pad.clickMark();
    if (!mark || this.host.brain.privacyMode) return;
    const p = this.padWorldPoint(mark.point);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(this.kbTiltRad);
    const flatten = this.padDepth / (this.padWidth * PAD_DEPTH_RATIO);
    ctx.transform(1, 0, this.padShear * flatten, flatten, 0, 0);
    ctx.globalAlpha *= mark.opacity;
    drawClickMark(ctx, 6.8 * mark.scale);
    ctx.restore();
  }

  drawMiniMouse(ctx: CanvasRenderingContext2D): void {
    if (this.pad.enabled) {
      const down = this.pad.pressed || this.host.brain.mouseLeftDown || this.host.brain.mouseRightDown;
      ctx.save();
      ctx.translate(this.mouseBaseX, this.mouseBaseY + this.host.deskHopY);
      ctx.rotate(this.kbTiltRad);
      const w = this.padWidth;
      const d = this.padDepth;
      const glassY = -d / 2 + 0.4 + this.padTravel;
      ctx.save();
      ctx.transform(1, 0, this.padShear, 1, 0, 0);
      const outline = (inset: number, drop: number, radius: number) => {
        const half = w / 2 - inset;
        const y0 = -d / 2 + inset;
        const y1 = d / 2 - inset;
        this.host.trapezoidPath(
          ctx,
          half * this.deskWidthScale(this.padCenterY + y0),
          half * this.deskWidthScale(this.padCenterY + y1),
          y0 + drop,
          y1 + drop,
          radius,
        );
      };
      ctx.fillStyle = 'rgba(37,43,51,.18)';
      outline(0, 2.8, 6.3);
      ctx.fill();
      const metal = ctx.createLinearGradient(-w / 2, 0, w / 2, d / 2);
      metal.addColorStop(0, '#c6cbd0');
      metal.addColorStop(0.55, '#b2b7bc');
      metal.addColorStop(1, '#939aa1');
      ctx.fillStyle = metal;
      outline(0, 0, 6.3);
      ctx.fill();
      const glass = ctx.createLinearGradient(0, glassY, w * 0.22, d / 2);
      glass.addColorStop(0, '#fdfdfc');
      glass.addColorStop(1, down ? '#dfe3e5' : '#e9ecee');
      ctx.fillStyle = glass;
      outline(0.8, this.padTravel - 0.4, 5.7);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#167486';
      for (const touch of this.pad.points) {
        const p = this.padOffset(touch);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, 2.85, (2.85 * d) / (w * PAD_DEPTH_RATIO), 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }
    const mx = this.mouseBaseX + this.mouseOffsetX;
    const my = this.mouseBaseY + this.mouseOffsetY + this.host.deskHopY * 1.35;
    const rx = 18.5;
    const ry = 23.0;
    const lPress = this.mouseLeftPress;
    const rPress = this.mouseRightPress;
    const mPress = Math.max(this.mouseMiddlePress, this.mouseScrollFlash);
    const colors = this.getMouseButtonColors();

    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(-0.06);

    // Soft 3D base rim / drop shadow
    ctx.save();
    if (!this.host.chromaKeyBg) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
      ctx.shadowBlur = 0; /* perf: no per-frame blur */
      ctx.shadowOffsetY = 3.5;
    }
    ctx.fillStyle = '#c8cac4';
    ctx.beginPath();
    ctx.ellipse(0, 1.8, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Main mouse palm shell (rear/palm at TOP closest to cat; split L/R buttons at BOTTOM pointing away from cat)
    const palmGrad = ctx.createLinearGradient(0, -ry, 0, 2);
    palmGrad.addColorStop(0.0, '#ecece7');
    palmGrad.addColorStop(1.0, '#f4f4f0');
    ctx.fillStyle = palmGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Clip inside mouse silhouette to render strictly separated Left / Right front button plates!
    // Mouse always stays cat-facing (#92): palm at TOP, buttons at BOTTOM, L = +X (inner), R = -X (outer)
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, rx - 0.5, ry - 0.5, 0, 0, Math.PI * 2);
    ctx.clip();

    const traceSeam = () => {
      ctx.moveTo(-rx - 2, -0.8);
      ctx.quadraticCurveTo(0, 1.8, rx + 2, -0.8);
    };

    // 1) Left Mouse Button plate (+X half -> inner-bottom in cat-facing orientation)
    ctx.beginPath();
    ctx.moveTo(0, 0.5);
    ctx.quadraticCurveTo(rx * 0.52, 0.4, rx + 2, -0.8);
    ctx.lineTo(rx + 2, ry + 2);
    ctx.lineTo(0, ry + 2);
    ctx.closePath();
    ctx.fillStyle = lPress > 0.08 ? colors.left : '#fafaf7';
    ctx.fill();
    if (lPress > 0.08) {
      ctx.fillStyle = `rgba(18, 22, 28, ${(0.18 * lPress).toFixed(3)})`;
      ctx.fillRect(0, -1, rx + 2, 3.8);
      ctx.fillRect(0, -1, 2.2, ry + 2);
    }

    // 2) Right Mouse Button plate (-X half -> outer-bottom in cat-facing orientation)
    ctx.beginPath();
    ctx.moveTo(-rx - 2, -0.8);
    ctx.quadraticCurveTo(-rx * 0.52, 0.4, 0, 0.5);
    ctx.lineTo(0, ry + 2);
    ctx.lineTo(-rx - 2, ry + 2);
    ctx.closePath();
    ctx.fillStyle = rPress > 0.08 ? colors.right : '#fafaf7';
    ctx.fill();
    if (rPress > 0.08) {
      ctx.fillStyle = `rgba(18, 22, 28, ${(0.18 * rPress).toFixed(3)})`;
      ctx.fillRect(-rx - 2, -1, rx + 2, 3.8);
      ctx.fillRect(-2.2, -1, 2.2, ry + 2);
    }

    // Crisp horizontal palm-to-button seam & vertical center L/R split line
    ctx.strokeStyle = 'rgba(42, 45, 52, 0.56)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    traceSeam();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(42, 45, 52, 0.66)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(0, 0.6);
    ctx.lineTo(0, ry + 1);
    ctx.stroke();

    // Recessed scroll wheel housing + interactive wheel (middle click & scroll glow)
    ctx.fillStyle = '#2d2f36';
    this.host.roundRect(ctx, -2.5, 4.2, 5.0, 9.4, 2.5);
    ctx.fill();

    ctx.fillStyle = mPress > 0.12 ? colors.middle : '#6b6f78';
    this.host.roundRect(ctx, -1.7, 5.0 + this.mouseMiddlePress * 0.8, 3.4, 7.6, 1.7);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-1.0, 8.8 + this.mouseMiddlePress * 0.8);
    ctx.lineTo(1.0, 8.8 + this.mouseMiddlePress * 0.8);
    ctx.stroke();

    // Always draw upright crisp L / R button legends in unobstructed front tips!
    ctx.font = '800 7.6px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = lPress > 0.12 ? '#14161a' : 'rgba(72, 76, 86, 0.56)';
    ctx.fillText('L', 7.4, 14.0 + lPress * 0.9);
    ctx.fillStyle = rPress > 0.12 ? '#ffffff' : 'rgba(72, 76, 86, 0.56)';
    ctx.fillText('R', -7.4, 14.0 + rPress * 0.9);

    ctx.restore(); // end mouse clip

    // Crisp outer silhouette stroke
    ctx.strokeStyle = '#2b2d34';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  drawKeyboard(ctx: CanvasRenderingContext2D): void {
    const layout = getKeyboardLayout(this.keyboardLayout);
    const isCatFacing = this.keyboardOrientation === 'cat';
    const mac = layout.id === 'macbook';
    const finish = macbookFinishes[this.whiteKeyboard ? 'white' : 'black'];
    const isDenseLayout = this.keyboardLayout === '108' || this.keyboardLayout === '98';
    const padX = 7;
    const padY = 6;
    const innerW = this.kbWidth - padX * 2;
    const innerH = this.kbHeight - padY * 2;

    ctx.save();
    ctx.translate(this.kbCenterX, this.kbCenterY + this.kbBounce * 1.1 + this.host.deskHopY);
    ctx.rotate(this.kbTiltRad);

    // True 3D desk trapezoid perspective: far edge (top) is narrower, near edge (bottom) is wider,
    // cleanly re-projected for BOTH cat-facing (Spacebar at narrow top) and viewer-facing (Esc/F-row at narrow top)!
    const topHalfW = (this.kbWidth * this.deskWidthScale(-this.kbHeight / 2)) / 2;
    const botHalfW = (this.kbWidth * this.deskWidthScale(this.kbHeight / 2)) / 2;
    const halfH = this.kbHeight / 2;
    const rowH = innerH / layout.totalRows;
    const unitW = innerW / layout.totalUnits;
    const gap = isDenseLayout ? 0.85 : 0.9;

    const drawSingleKey = (
      targetCtx: CanvasRenderingContext2D,
      key: KeySpec,
      press: number,
      isTailSelected: boolean,
      isTailHovered: boolean,
      pickerAccentTop: string,
      pickerAccentSide: string,
    ) => {
      const rY = key.rowY ?? key.row;
      const rSpan = key.rowSpan ?? 1;
      const screenRowTop = isCatFacing ? layout.totalRows - (rY + rSpan) : rY;
      const screenUStart = isCatFacing
        ? layout.totalUnits - (key.uStart + key.uWidth)
        : key.uStart;

      const rowCenterFrac = (screenRowTop + rSpan * 0.5) / layout.totalRows;
      const depthScale = 0.94 + rowCenterFrac * 0.09;

      const rawX = -innerW / 2 + screenUStart * unitW + gap * 0.5;
      const rawW = key.uWidth * unitW - gap;
      const x = rawX * depthScale;
      const w = rawW * depthScale;
      const y = -innerH / 2 + screenRowTop * rowH + gap * 0.5 + press * 2.0;
      const h = rSpan * rowH - gap - 0.8;

      let topColor = mac ? finish.top : '#f8f8f5';
      let sideColor = mac ? finish.side : '#d0d2cc';
      if (press > 0.14) {
        topColor = this.host.customSkin
          ? this.host.customSkin.accentColor
          : this.host.catBreed === 'dafeiyu'
            ? '#5cc8ff'
            : this.host.catBreed === 'ragdoll'
              ? '#7ac7ff'
              : '#d2f244';
        sideColor = this.host.customSkin
          ? this.host.customSkin.accentSideColor
          : this.host.catBreed === 'dafeiyu'
            ? '#2563eb'
            : this.host.catBreed === 'ragdoll'
              ? '#4690d8'
              : '#8cb014';
      } else if (isTailSelected) {
        topColor = pickerAccentTop;
        sideColor = pickerAccentSide;
      } else if (key.accent === 'orange') {
        topColor = '#f4a524';
        sideColor = '#c27a10';
      } else if (key.accent === 'mod') {
        topColor = '#efefeb';
        sideColor = '#c7c9c3';
      }

      // When overdrawing an animated key onto the cached base, paint the inner keybed strip behind it
      if (press > 0.01) {
        targetCtx.fillStyle = mac ? finish.plate : '#d4d6d1';
        targetCtx.fillRect(x - 0.4, -innerH / 2 + screenRowTop * rowH + gap * 0.5 - 0.4, w + 0.8, h + 3.8);
      }

      targetCtx.fillStyle = sideColor;
      this.host.roundRect(targetCtx, x, y + 1.4, w, h, 1.8);
      targetCtx.fill();

      targetCtx.fillStyle = topColor;
      this.host.roundRect(targetCtx, x, y, w, h - 0.9, 1.8);
      targetCtx.fill();

      if (isTailHovered) {
        targetCtx.save();
        targetCtx.strokeStyle = isTailSelected ? '#111214' : pickerAccentTop;
        targetCtx.lineWidth = 1.65;
        this.host.roundRect(targetCtx, x - 0.3, y - 0.3, w + 0.6, h - 0.3, 2.0);
        targetCtx.stroke();
        targetCtx.restore();
      } else if (isTailSelected) {
        targetCtx.save();
        targetCtx.strokeStyle = 'rgba(17, 18, 20, 0.55)';
        targetCtx.lineWidth = 0.85;
        this.host.roundRect(targetCtx, x + 0.25, y + 0.25, w - 0.5, h - 1.4, 1.6);
        targetCtx.stroke();
        targetCtx.restore();
      }

      if (mac) {
        targetCtx.save();
        targetCtx.translate(x + w / 2, y + (h - 0.9) / 2);
        paintMacBookLegend(
          targetCtx,
          key,
          w,
          h - 0.9,
          isCatFacing,
          press > 0.14 || isTailSelected ? '#111214' : finish.ink,
        );
        targetCtx.restore();
        return;
      }

      const legend = key.id === 'space' ? (isTailSelected ? '␣' : '') : key.id === 'esc' ? 'Esc' : key.label;
      if (legend) {
        const isWideWord = legend.length >= 3;
        const fontSize = isDenseLayout
          ? isWideWord
            ? 5.0
            : legend.length === 2
              ? 5.8
              : 7.2
          : isWideWord
            ? 5.6
            : legend.length === 2
              ? 6.4
              : 7.8;
        targetCtx.save();
        targetCtx.translate(x + w * 0.5, y + (h - 0.9) * 0.50);
        if (isCatFacing) {
          targetCtx.rotate(Math.PI);
        }
        targetCtx.font = `700 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
        targetCtx.fillStyle = press > 0.14 || isTailSelected
          ? '#111214'
          : key.accent === 'orange'
            ? '#ffffff'
            : '#2c2f36';
        targetCtx.textAlign = 'center';
        targetCtx.textBaseline = 'middle';
        targetCtx.fillText(legend, 0, 0);
        targetCtx.restore();
      }
    };

    const pickerAccentTop =
      this.host.catBreed === 'dafeiyu' ? '#5cc8ff' : this.host.catBreed === 'ragdoll' ? '#7ac7ff' : '#c8f538';
    const pickerAccentSide =
      this.host.catBreed === 'dafeiyu' ? '#2563eb' : this.host.catBreed === 'ragdoll' ? '#4690d8' : '#8cb014';

    if (!this.tailPickerActive) {
      // Cache the entire static keyboard (chassis + Gaussian shadowBlur + all 65/108 unpressed keycaps & legends)
      // on an offscreen canvas so each active frame is just 1 drawImage() + 0-3 pressed keys!
      const { uniformScale } = this.host.getViewportTransform();
      const cacheScale = Math.min(2.5, Math.max(1.5, Math.ceil(uniformScale * 2) / 2));
      const padMargin = 20;
      const cacheLogW = Math.ceil(botHalfW * 2 + padMargin * 2);
      const cacheLogH = Math.ceil(this.kbHeight + padMargin * 2);
      const nextKey = `${this.keyboardLayout}|${this.whiteKeyboard}|${this.keyboardOrientation}|${this.kbWidth}|${this.kbHeight}|${cacheScale}|${this.host.chromaKeyBg ? 1 : 0}`;

      if (!this.kbCacheCanvas || this.kbCacheKey !== nextKey) {
        if (!this.kbCacheCanvas) this.kbCacheCanvas = document.createElement('canvas');
        this.kbCacheCanvas.width = Math.round(cacheLogW * cacheScale);
        this.kbCacheCanvas.height = Math.round(cacheLogH * cacheScale);
        const cg = this.kbCacheCanvas.getContext('2d');
        if (cg) {
          cg.clearRect(0, 0, this.kbCacheCanvas.width, this.kbCacheCanvas.height);
          cg.save();
          cg.scale(cacheScale, cacheScale);
          cg.translate(cacheLogW * 0.5, cacheLogH * 0.5);

          cg.save();
          if (!this.host.chromaKeyBg) {
            cg.shadowColor = 'rgba(0, 0, 0, 0.34)';
            cg.shadowBlur = 11;
            cg.shadowOffsetY = 5;
          }
          cg.fillStyle = '#191a1e';
          this.host.trapezoidPath(cg, topHalfW, botHalfW, -halfH + 3.5, halfH + 5.5, 6.5);
          cg.fill();
          cg.restore();

          cg.fillStyle = mac ? finish.shell : '#24262c';
          cg.strokeStyle = '#363840';
          cg.lineWidth = 1.1;
          this.host.trapezoidPath(cg, topHalfW, botHalfW, -halfH, halfH, 6.5);
          cg.fill();
          cg.stroke();

          cg.fillStyle = mac ? finish.plate : '#d4d6d1';
          this.host.trapezoidPath(cg, topHalfW - 5, botHalfW - 5, -halfH + 4, halfH - 4, 3.5);
          cg.fill();

          for (const key of layout.keys) {
            drawSingleKey(cg, key, 0, false, false, pickerAccentTop, pickerAccentSide);
          }
          cg.restore();
          this.kbCacheKey = nextKey;
        }
      }

      if (this.kbCacheCanvas) {
        ctx.drawImage(this.kbCacheCanvas, -cacheLogW * 0.5, -cacheLogH * 0.5, cacheLogW, cacheLogH);
        for (const key of layout.keys) {
          const anim = this.keyAnims.get(key.id);
          const press = anim ? anim.pressAmount : 0;
          if (press > 0.01) {
            drawSingleKey(ctx, key, press, false, false, pickerAccentTop, pickerAccentSide);
          }
        }
      }
    } else {
      // Interactive tail-picker mode: draw live highlights & hover outlines
      ctx.save();
      if (!this.host.chromaKeyBg) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.34)';
        ctx.shadowBlur = 0; /* perf: no per-frame blur */
        ctx.shadowOffsetY = 5;
      }
      ctx.fillStyle = '#191a1e';
      this.host.trapezoidPath(ctx, topHalfW, botHalfW, -halfH + 3.5, halfH + 5.5, 6.5);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = mac ? finish.shell : '#24262c';
      ctx.strokeStyle = pickerAccentTop;
      ctx.lineWidth = 2.0;
      this.host.trapezoidPath(ctx, topHalfW, botHalfW, -halfH, halfH, 6.5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = mac ? finish.plate : '#d4d6d1';
      this.host.trapezoidPath(ctx, topHalfW - 5, botHalfW - 5, -halfH + 4, halfH - 4, 3.5);
      ctx.fill();

      const selectedTailKeys = this.tailPickerSelection ?? this.host.brain.tailKeyIdSet;
      for (const key of layout.keys) {
        const anim = this.keyAnims.get(key.id);
        const press = anim ? anim.pressAmount : 0;
        const isTailSelected = selectedTailKeys.has(key.id);
        const isTailHovered = this.tailPickerHoverId === key.id;
        drawSingleKey(ctx, key, press, isTailSelected, isTailHovered, pickerAccentTop, pickerAccentSide);
      }
    }

    if (this.host.brain.privacyClose > 0.08) {
      ctx.save();
      ctx.globalAlpha = this.host.brain.privacyClose;
      ctx.fillStyle = 'rgba(15, 20, 32, 0.74)';
      this.host.trapezoidPath(ctx, topHalfW - 2, botHalfW - 2, -halfH + 1.5, halfH - 1.5, 5.5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(244, 114, 182, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.font = '700 11.5px "Segoe UI", "PingFang SC", sans-serif';
      ctx.fillStyle = '#fbcfe8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const dots = this.clock.now() - this.host.brain.privacyTypingAt < 350 ? ' • • •' : '';
      const label = t(
        this.host.catBreed === 'dafeiyu' ? 'privacy.keys_hidden_dafeiyu' : 'privacy.keys_hidden',
      );
      ctx.fillText(label + dots, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  drawKeyBubbles(ctx: CanvasRenderingContext2D): void {
    const now = this.clock.now();

    for (const b of this.bubbles) {
      const age = now - b.createdAt;
      const t = Math.min(1, age / b.lifetime);

      let scale = 1;
      if (t < 0.11) {
        const p = t / 0.11;
        scale = 0.62 + Math.sin(p * Math.PI * 0.65) * 0.44;
      } else if (t > 0.76) {
        scale = 1 - ((t - 0.76) / 0.24) * 0.1;
      }
      const alpha = t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.28);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);
      ctx.scale(scale, scale);

      ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
      const textW = ctx.measureText(b.label).width;
      const boxW = b.isSpace ? 40 : Math.max(24, textW + 13);
      const boxH = 24;
      const bx = -boxW / 2;
      const by = -boxH / 2;

      if (!this.host.chromaKeyBg) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
        ctx.shadowBlur = 0; /* perf: no per-frame blur */
        ctx.shadowOffsetY = 2;
      }

      ctx.fillStyle = '#c8cac6';
      this.host.roundRect(ctx, bx, by + 2.2, boxW, boxH, 5.5);
      ctx.fill();

      ctx.shadowBlur =0; /* perf: no per-frame blur */
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(38, 40, 46, 0.42)';
      ctx.lineWidth = 1.05;
      this.host.roundRect(ctx, bx, by, boxW, boxH - 1.3, 5.5);
      ctx.fill();
      ctx.stroke();

      if (b.isSpace) {
        ctx.strokeStyle = '#222429';
        ctx.lineWidth = 1.55;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-9, -1);
        ctx.lineTo(-9, 2.0);
        ctx.lineTo(9, 2.0);
        ctx.lineTo(9, -1);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#1e2025';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.label, 0, -0.5);
      }

      ctx.restore();
    }
  }

  drawMouseBadges(ctx: CanvasRenderingContext2D): void {
    const now = this.clock.now();
    for (let i = 0; i < this.mouseBadges.length; i++) {
      const b = this.mouseBadges[i];
      const t = Math.min(1, (now - b.createdAt) / b.lifetime);
      let scale = 1;
      if (t < 0.14) {
        scale = 0.65 + Math.sin((t / 0.14) * Math.PI * 0.65) * 0.42;
      } else if (t > 0.72) {
        scale = 1 - ((t - 0.72) / 0.28) * 0.12;
      }
      const alpha = t < 0.68 ? 1 : Math.max(0, 1 - (t - 0.68) / 0.32);
      const liftY = t * 14 + (this.mouseBadges.length - 1 - i) * 18;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(b.x, b.y - liftY);
      ctx.scale(scale, scale);

      const boxW = 34;
      const boxH = 19;
      const bx = -boxW / 2;
      const by = -boxH / 2;

      if (!this.host.chromaKeyBg) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.24)';
        ctx.shadowBlur = 0; /* perf: no per-frame blur */
        ctx.shadowOffsetY = 1.5;
      }

      ctx.fillStyle = '#22242a';
      this.host.roundRect(ctx, bx, by + 1.6, boxW, boxH, 5);
      ctx.fill();

      ctx.shadowBlur =0; /* perf: no per-frame blur */
      ctx.fillStyle = b.color;
      ctx.strokeStyle = 'rgba(20, 22, 28, 0.45)';
      ctx.lineWidth = 1.0;
      this.host.roundRect(ctx, bx, by, boxW, boxH - 1.0, 5);
      ctx.fill();
      ctx.stroke();

      ctx.font = '800 9.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = b.label === 'RMB' && b.color === '#ff7b3b' ? '#ffffff' : '#14161a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.label, 0, -0.3);

      ctx.restore();
    }
  }


  // ───────────── moved from inside engine methods (P1/B3) ─────────────
  /** Mouse body follow, button press / scroll flash decay, badge expiry (was update §0). */
  updateMouseAnim(dt: number, now: number): void {
    const mLerp = 1 - Math.exp(-28 * dt);
    this.mouseOffsetX += (this.mouseTargetOffsetX - this.mouseOffsetX) * mLerp;
    this.mouseOffsetY += (this.mouseTargetOffsetY - this.mouseOffsetY) * mLerp;
    if (!this.host.brain.mouseLeftDown && this.mouseLeftPress > 0) {
      this.mouseLeftPress = Math.max(0, this.mouseLeftPress - dt * 5.8);
    }
    if (!this.host.brain.mouseRightDown && this.mouseRightPress > 0) {
      this.mouseRightPress = Math.max(0, this.mouseRightPress - dt * 5.8);
    }
    if (!this.host.brain.mouseMiddleDown && this.mouseMiddlePress > 0) {
      this.mouseMiddlePress = Math.max(0, this.mouseMiddlePress - dt * 5.8);
    }
    this.mouseScrollFlash = Math.max(0, this.mouseScrollFlash - dt * 4.5);
    this.mouseBadges = this.mouseBadges.filter((b) => now - b.createdAt < b.lifetime);
  }

  /** Drawing-tablet pen follow + stroke trail (was update §2, cat mode only). */
  updateTablet(dt: number, now: number): void {
    const penFollow = 1 - Math.exp(-18 * dt);
    this.tabletPenX += (this.tabletTargetPenX - this.tabletPenX) * penFollow;
    this.tabletPenY += (this.tabletTargetPenY - this.tabletPenY) * penFollow;
    const drawingNow = this.host.brain.mouseLeftDown && this.host.leftPaw.mode === 'mouse' && !this.host.brain.privacyMode;
    if (drawingNow) {
      const u = Math.max(0.05, Math.min(0.95, 0.5 + this.tabletPenX * 0.39));
      const v = Math.max(0.05, Math.min(0.95, 0.5 + this.tabletPenY * 0.37));
      const prev = this.tabletStrokes.length > 0 ? this.tabletStrokes[this.tabletStrokes.length - 1] : null;
      if (!prev || !this.tabletWasDrawing || Math.hypot(u - prev.u, v - prev.v) >= 0.014) {
        this.tabletStrokes.push({ u, v, at: now, breakLine: !this.tabletWasDrawing });
        if (this.tabletStrokes.length > 72) {
          this.tabletStrokes.shift();
        }
      }
    }
    this.tabletWasDrawing = drawingNow;
    while (this.tabletStrokes.length > 0 && now - this.tabletStrokes[0].at > 1380) {
      this.tabletStrokes.shift();
    }
  }

  /** Gamepad stick / trigger / button smoothing (was update §2, cat mode only). */
  updateGamepad(dt: number): void {
    this.gpClock += dt;
    const stickFollow = 1 - Math.exp(-30 * dt);
    this.gpSmLx += (this.gpTarget.lx - this.gpSmLx) * stickFollow;
    this.gpSmLy += (this.gpTarget.ly - this.gpSmLy) * stickFollow;
    this.gpSmRx += (this.gpTarget.rx - this.gpSmRx) * stickFollow;
    this.gpSmRy += (this.gpTarget.ry - this.gpSmRy) * stickFollow;
    this.gpSmLt += (this.gpTarget.lt - this.gpSmLt) * stickFollow;
    this.gpSmRt += (this.gpTarget.rt - this.gpSmRt) * stickFollow;

    const btnDown = 1 - Math.exp(-48 * dt);
    const btnUp = 1 - Math.exp(-20 * dt);
    let anyBtn = 0;
    for (let i = 0; i < 12; i++) {
      const down = (this.gpTarget.buttons & (1 << i)) !== 0 ? 1 : 0;
      const cur = this.gpBtnAnim[i];
      const next = cur + (down - cur) * (down ? btnDown : btnUp);
      this.gpBtnAnim[i] = !down && next < 0.002 ? 0 : next;
      if (this.gpBtnAnim[i] > anyBtn) anyBtn = this.gpBtnAnim[i];
    }
    this.gpBounce = Math.max(0, this.gpBounce - dt * 5.4);
    this.gpTapL = Math.max(0, this.gpTapL - dt * 9.0);
    this.gpTapR = Math.max(0, this.gpTapR - dt * 9.0);
  }

  /** Keycap press-amount decay (was update §3). */
  updateKeyAnims(dt: number): void {
    for (const anim of this.keyAnims.values()) {
      if (!anim.pressed && anim.pressAmount > 0) {
        anim.pressAmount = Math.max(0, anim.pressAmount - dt * 5.0);
      }
    }
  }

  /** Keycap bubble expiry, re-layout and float (was end of update). */
  updateBubbles(dt: number, now: number): void {
    const beforeLen = this.bubbles.length;
    this.bubbles = this.bubbles.filter((b) => now - b.createdAt < b.lifetime);
    if (this.bubbles.length !== beforeLen) {
      this.layoutBubbles();
    }
    for (const b of this.bubbles) {
      const age = (now - b.createdAt) / b.lifetime;
      b.x += (b.targetX - b.x) * (1 - Math.exp(-18 * dt));
      const desiredY = b.targetY - age * 10;
      b.y += (desiredY - b.y) * (1 - Math.exp(-16 * dt));
    }
  }

  /** Per-layout placement of seat, keyboard deck and mouse/trackpad (65/98/108/macbook; sprite-avatar offsets). */
  syncLayoutPositions(isBigFish: boolean): void {
    if (this.keyboardLayout === '108') {
      this.logicalW = 540;
      this.logicalH = 456;
      this.catCenterX = 278;
      this.catTopY = 66;
      this.catBaseY = 292;
      this.kbCenterX = 290;
      this.kbCenterY = 356;
      this.kbWidth = 398;
      this.kbHeight = 96;
      this.kbTiltRad = (2.4 * Math.PI) / 180;
      this.mouseBaseX = isBigFish ? 54 : 46;
      this.mouseBaseY = isBigFish ? 332 : 342;
    } else if (this.keyboardLayout === '98') {
      this.logicalW = 480;
      this.logicalH = 450;
      this.catCenterX = 238;
      this.catTopY = 74;
      this.catBaseY = 300;
      this.kbCenterX = isBigFish ? 264 : 254;
      this.kbCenterY = 355;
      this.kbWidth = 342;
      this.kbHeight = 96;
      this.kbTiltRad = (2.8 * Math.PI) / 180;
      this.mouseBaseX = isBigFish ? 62 : 50;
      this.mouseBaseY = isBigFish ? 328 : 338;
    } else {
      this.logicalW = 420;
      this.logicalH = 440;
      this.catCenterX = 196;
      this.catTopY = 82;
      this.catBaseY = 308;
      this.kbCenterX = isBigFish ? 234 : 214;
      this.kbCenterY = 353;
      this.kbWidth = 266;
      this.kbHeight = this.keyboardLayout === 'macbook' ? 88 : 74;
      this.kbTiltRad = (3.4 * Math.PI) / 180;
      this.mouseBaseX = isBigFish ? 72 : 54;
      this.mouseBaseY = isBigFish ? 322 : 334;
    }
    if (!this.mouseVisible && !this.tabletActive) {
      this.kbCenterX = this.logicalW * 0.5;
      this.catCenterX = isBigFish ? this.logicalW * 0.5 : this.logicalW * 0.5 - 6;
    } else if (this.pad.enabled && !this.tabletActive) {
      this.kbCenterX += 24;
      const x = this.padCenterX * this.deskWidthScale(this.padCenterY);
      const y = this.padCenterY;
      const c = Math.cos(this.kbTiltRad);
      const s = Math.sin(this.kbTiltRad);
      this.mouseBaseX = this.kbCenterX + c * x - s * y;
      this.mouseBaseY = this.kbCenterY + s * x + c * y;
    }
  }

  /** Keycap under a logical-space point (keyboard deck geometry; was the tail of hitTestKeyAtClientPoint). */
  hitTestKeyLogical(lx: number, ly: number): KeySpec | null {
    const dx = lx - this.kbCenterX;
    const dy = ly - (this.kbCenterY + this.kbBounce * 1.1 + this.host.deskHopY);
    const cos = Math.cos(-this.kbTiltRad);
    const sin = Math.sin(-this.kbTiltRad);
    const kx = dx * cos - dy * sin;
    const ky = dx * sin + dy * cos;

    const padX = 7;
    const padY = 6;
    const innerW = this.kbWidth - padX * 2;
    const innerH = this.kbHeight - padY * 2;
    if (
      Math.abs(kx) > this.kbWidth * KEYBOARD_HIT_HALF_WIDTH_RATIO ||
      Math.abs(ky) > this.kbHeight * KEYBOARD_HIT_HALF_HEIGHT_RATIO
    ) {
      return null;
    }

    const layout = getKeyboardLayout(this.keyboardLayout);
    const isCatFacing = this.keyboardOrientation === 'cat';
    const isCompactWide = this.keyboardLayout === '108' || this.keyboardLayout === '98';
    const rowH = innerH / layout.totalRows;
    const unitW = innerW / layout.totalUnits;
    const gap = isCompactWide ? 0.85 : 0.9;
    const hitPad = 0.75;

    for (const key of layout.keys) {
      const rY = key.rowY ?? key.row;
      const rSpan = key.rowSpan ?? 1;
      const screenRowTop = isCatFacing ? layout.totalRows - (rY + rSpan) : rY;
      const screenUStart = isCatFacing
        ? layout.totalUnits - (key.uStart + key.uWidth)
        : key.uStart;
      const rowCenterFrac = (screenRowTop + rSpan * 0.5) / layout.totalRows;
      const depthScale = 0.94 + rowCenterFrac * 0.09;

      const rawX = -innerW / 2 + screenUStart * unitW + gap * 0.5;
      const rawW = key.uWidth * unitW - gap;
      const x = rawX * depthScale;
      const w = rawW * depthScale;
      const y = -innerH / 2 + screenRowTop * rowH + gap * 0.5;
      const h = rSpan * rowH - gap - 0.8;

      if (
        kx >= x - hitPad &&
        kx <= x + w + hitPad &&
        ky >= y - hitPad &&
        ky <= y + h + hitPad
      ) {
        return key;
      }
    }
    return null;
  }

  /** behindAvatar layer for the sprite avatar (大肥鱼): mouse + keyboard + pad click. */
  renderDeskSprite(ctx: CanvasRenderingContext2D, peekP: number): void {
    ctx.save();
    if (peekP > 0.01) {
      ctx.globalAlpha = Math.max(0, 1 - peekP * 1.35);
      ctx.translate(0, peekP * 54);
    }
    if (this.mouseVisible) {
      this.drawMiniMouse(ctx);
    }
    this.drawKeyboard(ctx);
    if (this.mouseVisible) {
      this.drawPadClick(ctx);
    }
    ctx.restore();
  }

  /** behindAvatar layer for the cat: gamepad OR (tablet / mouse) + keyboard + pad click. */
  renderDeskCat(ctx: CanvasRenderingContext2D, peekP: number): void {
    if (this.gamepadActive) {
      this.drawGamepad2D(ctx, peekP);
    } else {
      ctx.save();
      if (peekP > 0.01) {
        ctx.globalAlpha = Math.max(0, 1 - peekP * 1.35);
        ctx.translate(0, peekP * 54);
      }
      if (this.tabletActive) {
        this.drawDrawingTablet(ctx);
      } else if (this.mouseVisible) {
        this.drawMiniMouse(ctx);
      }
      this.drawKeyboard(ctx);
      if (!this.tabletActive && this.mouseVisible) this.drawPadClick(ctx);
      ctx.restore();
    }
  }

  // ───────────── render layers (Scene 分层：角色后 / 角色前 / 覆盖层) ─────────────
  /**
   * behindAvatar  = desk peripherals, drawn before the tail/body so paws & the 3rd-hand tail sit on top
   *                 (upstream render(): "键鼠在尾巴下、爪子在键盘上");
   * frontOfAvatar = the treat prop, drawn over the body but under the paws that hug it;
   * overlay       = keycap bubbles + mouse badges, outside the peek transform.
   * Gating (peek thresholds, privacy, bubbles on/off) stays with the caller.
   */
  renderLayer(layer: Scene2DLayer, ctx: CanvasRenderingContext2D, peekP = 0, variant: 'cat' | 'sprite' = 'cat'): void {
    if (layer === 'behindAvatar') {
      if (variant === 'sprite') this.renderDeskSprite(ctx, peekP);
      else this.renderDeskCat(ctx, peekP);
    } else if (layer === 'frontOfAvatar') {
      this.drawTreatStick2D(ctx);
    } else {
      this.drawKeyBubbles(ctx);
      this.drawMouseBadges(ctx);
    }
  }


  /** Screen-x from which a key counts as a right-edge key for the 'edge' tail mode (was inline in shouldUseTailForKey). */
  edgeTailThresholdX(): number {
    return this.keyboardLayout === '108'
      ? this.kbCenterX + this.kbWidth * 0.22
      : this.keyboardLayout === '98'
        ? this.kbCenterX + this.kbWidth * 0.26
        : this.kbCenterX + this.kbWidth * 0.34;
  }

  // ───────────── SceneAnchors (p1-interfaces §5) ─────────────
  /**
   * Read-only snapshot of where things are on the desk, in 2D logical pixels. Nothing in the
   * engine reads it yet (B3 is a pure move); B4's Brain/Avatar split consumes it. Calling it has
   * no side effects (no RNG, no state writes).
   */
  anchors(): SceneAnchors {
    const layout = getKeyboardLayout(this.keyboardLayout);
    const specOf = (keyId: string) => layout.keys.find((k) => k.id === keyId) ?? null;
    const mx = this.mouseBaseX + this.mouseOffsetX;
    const my = this.mouseBaseY + this.mouseOffsetY;
    // Same local → world mapping as the mouse-button point handed to the sprite avatar (buildDaFeiYuLayout).
    const ang = this.kbTiltRad + Math.PI;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const btn = (localX: number) => {
      const localY = -10.5;
      return p2(mx + localX * c - localY * s, my + localX * s + localY * c);
    };
    const padOn = this.pad.enabled && !this.tabletActive;
    const { offsetX, offsetY, uniformScale } = this.host.getViewportTransform();
    const vs = Math.max(0.001, uniformScale);
    const cw = this.host.canvas.width;
    const ch = this.host.canvas.height;
    const tm = this.tabletActive ? this.getTablet2DMetrics() : null;
    const gp = this.gamepadActive ? this.computeGamepad2DLimbs() : null;
    return {
      space: '2d',
      layout: this.keyboardLayout,
      orientation: this.keyboardOrientation,
      seat: { center: p2(this.catCenterX, this.catBaseY), baseY: this.catBaseY, height: this.catHeight },
      keyboard: {
        center: p2(this.kbCenterX, this.kbCenterY),
        width: this.kbWidth,
        height: this.kbHeight,
        tiltRad: this.kbTiltRad,
        keyCenter: (keyId) => {
          const spec = specOf(keyId);
          if (!spec) return null;
          const w = this.getKeyWorldCenter(spec);
          return p2(w.x, w.y);
        },
        clampToSurface: (pt) => {
          const w = this.clampToKeyboardSurface({ x: pt.p.x, y: pt.p.y });
          return p2(w.x, w.y);
        },
        keyIdForVk: (vk) => resolveKeyByVk(vk, this.keyboardLayout)?.id ?? null,
        keyColumn: (keyId) => {
          const spec = specOf(keyId);
          return spec ? { col: spec.uStart + spec.uWidth * 0.5, total: layout.totalUnits } : null;
        },
        // Geometry only; the WASD protection of 'edge' mode is Brain policy (EDGE_PROTECTED_WASD_IDS).
        isRightEdgeTailKey: (keyId) => {
          const spec = specOf(keyId);
          return spec ? this.getKeyWorldCenter(spec).x >= this.edgeTailThresholdX() : false;
        },
      },
      mouse:
        this.mouseVisible && !this.tabletActive && !this.gamepadActive
          ? {
              visible: true,
              body: p2(mx, my),
              buttons: { left: btn(-6.5), right: btn(6.5), middle: btn(0) },
              grip: padOn ? (() => { const w = this.padWorldPoint(); return p2(w.x, w.y); })() : p2(mx, my),
            }
          : null,
      trackpad: padOn
        ? {
            contacts: this.pad.points.map((pt) => { const w = this.padWorldPoint(pt); return p2(w.x, w.y); }),
            surface: p2(this.mouseBaseX, this.mouseBaseY),
          }
        : null,
      tablet: tm
        ? { pen: p2(tm.nibX, tm.nibY), surface: p2(tm.cx, tm.cy), drawing: this.tabletWasDrawing }
        : null,
      gamepad: gp
        ? {
            leftGrip: p2(gp.left.x, gp.left.y),
            rightGrip: p2(gp.right.x, gp.right.y),
            tailButton: gp.tail ? p2(gp.tail.x, gp.tail.y) : null,
            tailKey: gp.tail ? gp.tailKey : null,
          }
        : null,
      treatProp:
        this.host.brain.treatPopScale > 0.01
          ? { tip: p2(this.host.brain.treatTipX, this.host.brain.treatTipY), goal: p2(this.host.brain.treatGoalX, this.host.brain.treatGoalY) }
          : null,
      viewportEdges: {
        left: -offsetX / vs,
        right: (cw - offsetX) / vs,
        top: -offsetY / vs,
        bottom: (ch - offsetY) / vs,
      },
    };
  }
}
