/**
 * Scene3D — adapter around the 3D desk (`KeyboardAndMouse3D`, src/keyboard3d.ts).
 *
 * P1 / B3 ("搬家"): the 3D desk was already a separate object; this adapter makes it the
 * engine's Scene, owns its construction (with the engine's injected Clock, so the desk's
 * trackpad no longer reads the global clock), routes the scene-only calls (config, input
 * animation, per-frame update, key hit-test, dispose) and exposes SceneAnchors.
 * The engine still reaches the desk directly for limb targets (keyTopWorld, gamepadLimbTargets,
 * mouseTopWorld …) through a `desk` getter; B4/B5 move those reads onto anchors().
 *
 * 3D renders as one three.js scene graph, so the Scene's "behind / in front of the avatar"
 * layering is done by renderOrder inside KeyboardAndMouse3D, not by separate draw passes.
 */
import * as THREE from 'three';
import type { GamepadInputState } from '../gamepadTypes';
import { KeyboardAndMouse3D } from '../keyboard3d';
import { getKeyboardLayout, resolveKeyByVk, type KeyboardLayoutId, type KeySpec } from '../keyboardLayout';
import type { Clock } from '../pet/runtime';
import type { SceneAnchors, ScenePoint } from '../pet/types';
import type { KeyboardOrientation } from '../tailKeyTypes';
import type { PadPoint } from '../trackpad';

const p3 = (v: THREE.Vector3): ScenePoint => ({ space: '3d', p: { x: v.x, y: v.y, z: v.z } });

/** What the engine (not the desk) knows and the anchors need. */
export interface Scene3DAnchorExtras {
  /** Treat prop tip / goal (owned by the engine's treat phase machine until B4/B5). */
  treatProp?: { tip: THREE.Vector3; goal: THREE.Vector3 } | null;
  /** Visible frustum edges at the cat's depth (engine frustumEdgeX; runtime/camera concern). */
  viewportEdges?: { left: number; right: number; top: number; bottom: number };
}

export class Scene3D {
  readonly desk: KeyboardAndMouse3D;
  /** Where the avatar sits (the engine's homePos; shared reference, never written here). */
  private readonly seat: THREE.Vector3;

  constructor(threeScene: THREE.Scene, clock: Clock, seat: THREE.Vector3) {
    this.desk = new KeyboardAndMouse3D(threeScene, clock);
    this.seat = seat;
  }

  // ───────────── config ─────────────
  setKeyboardConfig(layout: KeyboardLayoutId, orientation: KeyboardOrientation, white = false): void {
    this.desk.rebuildBoard(layout, orientation, white);
  }
  setTabletActive(active: boolean): void {
    this.desk.setTabletActive(active);
  }
  setGamepadActive(active: boolean): void {
    this.desk.setGamepadActive(active);
  }
  setTrackpad(enabled: boolean): void {
    this.desk.setTrackpad(enabled);
  }

  // ───────────── scene-side input animation ─────────────
  onGamepadState(state: GamepadInputState): void {
    this.desk.setGamepadState(state);
  }
  onTrackpad(points: readonly PadPoint[]): void {
    this.desk.setContacts(points);
  }

  // ───────────── frame ─────────────
  update(dt: number, leftDown: boolean, rightDown: boolean, deskHopY: number, privacyAlpha: number, mousing = true): void {
    this.desk.update(dt, leftDown, rightDown, deskHopY, privacyAlpha, mousing);
  }

  hitTestKey(raycaster: THREE.Raycaster): KeySpec | null {
    return this.desk.hitTestKey(raycaster);
  }

  dispose(): void {
    this.desk.dispose();
  }

  // ───────────── SceneAnchors (p1-interfaces §5) ─────────────
  /**
   * World-space anchors. Not read by the engine yet (B3 is a pure move). Reading refreshes
   * three.js world matrices of desk groups (idempotent; the renderer does the same each frame)
   * but writes no simulation state.
   */
  anchors(extra: Scene3DAnchorExtras = {}): SceneAnchors {
    const d = this.desk;
    const layoutId = d.getLayoutId();
    const layout = getKeyboardLayout(layoutId);
    const specOf = (keyId: string) => layout.keys.find((k) => k.id === keyId) ?? null;
    const tablet = d.isTabletActive();
    const gamepad = d.isGamepadActive();
    const padOn = d.isTrackpadEnabled() && !tablet;
    let gp: SceneAnchors['gamepad'] = null;
    if (gamepad) {
      const l = new THREE.Vector3();
      const r = new THREE.Vector3();
      const t = new THREE.Vector3();
      const res = d.gamepadLimbTargets(l, r, t);
      gp = { leftGrip: p3(l), rightGrip: p3(r), tailButton: res.tailActive ? p3(t) : null, tailKey: null };
    }
    const top = d.mouseTopWorld(new THREE.Vector3());
    return {
      space: '3d',
      layout: layoutId,
      orientation: d.getOrientation(),
      seat: { center: p3(this.seat), baseY: this.seat.y, height: 0 },
      keyboard: {
        center: p3(d.boardCenterWorld(new THREE.Vector3())),
        width: d.getBoardWidth(),
        height: 0, // 3D deck depth is implicit in key positions; not exposed by the desk
        tiltRad: d.boardTiltRad(),
        keyCenter: (keyId) => (d.getKeyById(keyId) ? p3(d.keyTopWorld(keyId, new THREE.Vector3())) : null),
        // keyTopWorld already lands on the keycap top; nothing to clamp in 3D.
        clampToSurface: (pt) => pt,
        keyIdForVk: (vk) => resolveKeyByVk(vk, layoutId)?.id ?? null,
        keyColumn: (keyId) => {
          const spec = specOf(keyId);
          return spec ? { col: spec.uStart + spec.uWidth * 0.5, total: layout.totalUnits } : null;
        },
        isRightEdgeTailKey: (keyId) => d.isRightEdgeTailKey(keyId),
      },
      // The 3D desk exposes one contact point on the mouse (the click target); all buttons map to it.
      mouse:
        !tablet && !gamepad
          ? { visible: true, body: p3(top), buttons: { left: p3(top), right: p3(top), middle: p3(top) }, grip: p3(top) }
          : null,
      trackpad: padOn ? { contacts: d.trackpadContactsWorld().map(p3), surface: p3(top) } : null,
      tablet: tablet
        ? { pen: p3(top), surface: p3(d.tabletSurfaceWorld(new THREE.Vector3())), drawing: d.isTabletDrawing() }
        : null,
      gamepad: gp,
      treatProp: extra.treatProp ? { tip: p3(extra.treatProp.tip), goal: p3(extra.treatProp.goal) } : null,
      viewportEdges: extra.viewportEdges ?? { left: NaN, right: NaN, top: NaN, bottom: NaN },
    };
  }
}
