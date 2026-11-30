/**
 * PetHost — the single front door (Facade) for every entry point (P1 · B2).
 *
 * main.ts (desktop), androidEntry.ts, obsMain.ts and website/src/main.ts, plus the AI
 * companion (agentCompanion.ts) and desktop/hotkey interactions (petInteraction.ts), talk to
 * a PetHost instead of a raw KuroCatEngine / KuroCatEngine3D.
 *
 * B2 rules
 *  - 1:1 delegation to the old engines, behaviour unchanged (baseline 224/224 identical).
 *  - Every duration on this API is **milliseconds**. The 3D engine still takes seconds
 *    internally; PetHost3D converts (`ms / 1000`) — the only place that knows.
 *    Omitting a duration still means "the engine's own default" (2D and 3D defaults differ
 *    today, e.g. triggerCuriousDemo 3500 ms vs 3.6 s; unifying them is a rule change for B5).
 *  - The member list is exactly what the entry points use today (generated from the
 *    TypeScript checker, see notes/p1-b2-report.md); later batches shrink it as the
 *    Brain / Scene / Avatar split lands. Add a member here before an entry uses it.
 *  - Engines are imported as types only, so the lazily loaded 3D chunk (three.js) stays
 *    out of the main bundle.
 *
 * The delegations were generated once from the TypeScript checker's list of engine members
 * the callers touch; maintain by hand from here and keep the 2D/3D halves in step.
 */
import type { KuroCatEngine } from '../catEngine';
import type { KuroCatEngine3D } from '../catEngine3d';
import type { Ms } from './runtime';
import type { PetHostFacadeSubset } from './types';

type E2 = KuroCatEngine;
type E3 = KuroCatEngine3D;

/** Facade over the 2D canvas engine. */
export class PetHost2D {
  readonly kind = '2d' as const;
  readonly engine: KuroCatEngine;

  constructor(engine: KuroCatEngine) {
    this.engine = engine;
  }

  applyRemotePet(...a: Parameters<E2['applyRemotePet']>): ReturnType<E2['applyRemotePet']> {
    return this.engine.applyRemotePet(...a);
  }
  applyRemoteTap(...a: Parameters<E2['applyRemoteTap']>): ReturnType<E2['applyRemoteTap']> {
    return this.engine.applyRemoteTap(...a);
  }
  callCatByName(...a: Parameters<E2['callCatByName']>): ReturnType<E2['callCatByName']> {
    return this.engine.callCatByName(...a);
  }
  getKeyboardClientBounds(...a: Parameters<E2['getKeyboardClientBounds']>): ReturnType<E2['getKeyboardClientBounds']> {
    return this.engine.getKeyboardClientBounds(...a);
  }
  getLogicalSize(...a: Parameters<E2['getLogicalSize']>): ReturnType<E2['getLogicalSize']> {
    return this.engine.getLogicalSize(...a);
  }
  getPeekEdge(...a: Parameters<E2['getPeekEdge']>): ReturnType<E2['getPeekEdge']> {
    return this.engine.getPeekEdge(...a);
  }
  getSleepStatus(...a: Parameters<E2['getSleepStatus']>): ReturnType<E2['getSleepStatus']> {
    return this.engine.getSleepStatus(...a);
  }
  getTreatStatus(...a: Parameters<E2['getTreatStatus']>): ReturnType<E2['getTreatStatus']> {
    return this.engine.getTreatStatus(...a);
  }
  hitTestCatZoneAtClientPoint(...a: Parameters<E2['hitTestCatZoneAtClientPoint']>): ReturnType<E2['hitTestCatZoneAtClientPoint']> {
    return this.engine.hitTestCatZoneAtClientPoint(...a);
  }
  hitTestKeyAtClientPoint(...a: Parameters<E2['hitTestKeyAtClientPoint']>): ReturnType<E2['hitTestKeyAtClientPoint']> {
    return this.engine.hitTestKeyAtClientPoint(...a);
  }
  hitTestNameTagAtClientPoint(...a: Parameters<E2['hitTestNameTagAtClientPoint']>): ReturnType<E2['hitTestNameTagAtClientPoint']> {
    return this.engine.hitTestNameTagAtClientPoint(...a);
  }
  get keyboardLayout(): E2['keyboardLayout'] {
    return this.engine.keyboardLayout;
  }
  set keyboardLayout(v: E2['keyboardLayout']) {
    this.engine.keyboardLayout = v;
  }
  get onAfterRender(): E2['onAfterRender'] {
    return this.engine.onAfterRender;
  }
  set onAfterRender(v: E2['onAfterRender']) {
    this.engine.onAfterRender = v;
  }
  onCatTapAtClientPoint(...a: Parameters<E2['onCatTapAtClientPoint']>): ReturnType<E2['onCatTapAtClientPoint']> {
    return this.engine.onCatTapAtClientPoint(...a);
  }
  get onDeepSleep(): E2['onDeepSleep'] {
    return this.engine.onDeepSleep;
  }
  set onDeepSleep(v: E2['onDeepSleep']) {
    this.engine.onDeepSleep = v;
  }
  onGamepadState(...a: Parameters<E2['onGamepadState']>): ReturnType<E2['onGamepadState']> {
    return this.engine.onGamepadState(...a);
  }
  onGlobalMouseMove(...a: Parameters<E2['onGlobalMouseMove']>): ReturnType<E2['onGlobalMouseMove']> {
    return this.engine.onGlobalMouseMove(...a);
  }
  get onInteractionSync(): E2['onInteractionSync'] {
    return this.engine.onInteractionSync;
  }
  set onInteractionSync(v: E2['onInteractionSync']) {
    this.engine.onInteractionSync = v;
  }
  onKeyDown(...a: Parameters<E2['onKeyDown']>): ReturnType<E2['onKeyDown']> {
    return this.engine.onKeyDown(...a);
  }
  onKeyUp(...a: Parameters<E2['onKeyUp']>): ReturnType<E2['onKeyUp']> {
    return this.engine.onKeyUp(...a);
  }
  onMouseDown(...a: Parameters<E2['onMouseDown']>): ReturnType<E2['onMouseDown']> {
    return this.engine.onMouseDown(...a);
  }
  onMouseUp(...a: Parameters<E2['onMouseUp']>): ReturnType<E2['onMouseUp']> {
    return this.engine.onMouseUp(...a);
  }
  onMouseWheel(...a: Parameters<E2['onMouseWheel']>): ReturnType<E2['onMouseWheel']> {
    return this.engine.onMouseWheel(...a);
  }
  onPointerSpeedSample(...a: Parameters<E2['onPointerSpeedSample']>): ReturnType<E2['onPointerSpeedSample']> {
    return this.engine.onPointerSpeedSample(...a);
  }
  onPrivacyTyping(...a: Parameters<E2['onPrivacyTyping']>): ReturnType<E2['onPrivacyTyping']> {
    return this.engine.onPrivacyTyping(...a);
  }
  onTrackpad(...a: Parameters<E2['onTrackpad']>): ReturnType<E2['onTrackpad']> {
    return this.engine.onTrackpad(...a);
  }
  get onTreatUpdate(): E2['onTreatUpdate'] {
    return this.engine.onTreatUpdate;
  }
  set onTreatUpdate(v: E2['onTreatUpdate']) {
    this.engine.onTreatUpdate = v;
  }
  onWindowCursor(...a: Parameters<E2['onWindowCursor']>): ReturnType<E2['onWindowCursor']> {
    return this.engine.onWindowCursor(...a);
  }
  previewTailTap(...a: Parameters<E2['previewTailTap']>): ReturnType<E2['previewTailTap']> {
    return this.engine.previewTailTap(...a);
  }
  get privacyMode(): E2['privacyMode'] {
    return this.engine.privacyMode;
  }
  set privacyMode(v: E2['privacyMode']) {
    this.engine.privacyMode = v;
  }
  releaseCachedResources(...a: Parameters<E2['releaseCachedResources']>): ReturnType<E2['releaseCachedResources']> {
    return this.engine.releaseCachedResources(...a);
  }
  resize(...a: Parameters<E2['resize']>): ReturnType<E2['resize']> {
    return this.engine.resize(...a);
  }
  setCatAppearance(...a: Parameters<E2['setCatAppearance']>): ReturnType<E2['setCatAppearance']> {
    return this.engine.setCatAppearance(...a);
  }
  setChromaKeyBg(...a: Parameters<E2['setChromaKeyBg']>): ReturnType<E2['setChromaKeyBg']> {
    return this.engine.setChromaKeyBg(...a);
  }
  setDragging(...a: Parameters<E2['setDragging']>): ReturnType<E2['setDragging']> {
    return this.engine.setDragging(...a);
  }
  setEyeGazeMode(...a: Parameters<E2['setEyeGazeMode']>): ReturnType<E2['setEyeGazeMode']> {
    return this.engine.setEyeGazeMode(...a);
  }
  setFpsCap(...a: Parameters<E2['setFpsCap']>): ReturnType<E2['setFpsCap']> {
    return this.engine.setFpsCap(...a);
  }
  setGameActive(...a: Parameters<E2['setGameActive']>): ReturnType<E2['setGameActive']> {
    return this.engine.setGameActive(...a);
  }
  setGamepadActive(...a: Parameters<E2['setGamepadActive']>): ReturnType<E2['setGamepadActive']> {
    return this.engine.setGamepadActive(...a);
  }
  setHeadphones(...a: Parameters<E2['setHeadphones']>): ReturnType<E2['setHeadphones']> {
    return this.engine.setHeadphones(...a);
  }
  setKeyboardConfig(...a: Parameters<E2['setKeyboardConfig']>): ReturnType<E2['setKeyboardConfig']> {
    return this.engine.setKeyboardConfig(...a);
  }
  setMouseVisible(...a: Parameters<E2['setMouseVisible']>): ReturnType<E2['setMouseVisible']> {
    return this.engine.setMouseVisible(...a);
  }
  setNameTag(...a: Parameters<E2['setNameTag']>): ReturnType<E2['setNameTag']> {
    return this.engine.setNameTag(...a);
  }
  setPeekEdge(...a: Parameters<E2['setPeekEdge']>): ReturnType<E2['setPeekEdge']> {
    return this.engine.setPeekEdge(...a);
  }
  setPeekPreview(...a: Parameters<E2['setPeekPreview']>): ReturnType<E2['setPeekPreview']> {
    return this.engine.setPeekPreview(...a);
  }
  setPrivacyMode(...a: Parameters<E2['setPrivacyMode']>): ReturnType<E2['setPrivacyMode']> {
    return this.engine.setPrivacyMode(...a);
  }
  setRenderScale(...a: Parameters<E2['setRenderScale']>): ReturnType<E2['setRenderScale']> {
    return this.engine.setRenderScale(...a);
  }
  setTabletActive(...a: Parameters<E2['setTabletActive']>): ReturnType<E2['setTabletActive']> {
    return this.engine.setTabletActive(...a);
  }
  setTailKeyConfig(...a: Parameters<E2['setTailKeyConfig']>): ReturnType<E2['setTailKeyConfig']> {
    return this.engine.setTailKeyConfig(...a);
  }
  setTailPickerActive(...a: Parameters<E2['setTailPickerActive']>): ReturnType<E2['setTailPickerActive']> {
    return this.engine.setTailPickerActive(...a);
  }
  setTailPickerHover(...a: Parameters<E2['setTailPickerHover']>): ReturnType<E2['setTailPickerHover']> {
    return this.engine.setTailPickerHover(...a);
  }
  setTrackpad(...a: Parameters<E2['setTrackpad']>): ReturnType<E2['setTrackpad']> {
    return this.engine.setTrackpad(...a);
  }
  setTreatAutoDemo(...a: Parameters<E2['setTreatAutoDemo']>): ReturnType<E2['setTreatAutoDemo']> {
    return this.engine.setTreatAutoDemo(...a);
  }
  setTreatFlavor(...a: Parameters<E2['setTreatFlavor']>): ReturnType<E2['setTreatFlavor']> {
    return this.engine.setTreatFlavor(...a);
  }
  setTreatPointer(...a: Parameters<E2['setTreatPointer']>): ReturnType<E2['setTreatPointer']> {
    return this.engine.setTreatPointer(...a);
  }
  get showKeyBubbles(): E2['showKeyBubbles'] {
    return this.engine.showKeyBubbles;
  }
  set showKeyBubbles(v: E2['showKeyBubbles']) {
    this.engine.showKeyBubbles = v;
  }
  start(...a: Parameters<E2['start']>): ReturnType<E2['start']> {
    return this.engine.start(...a);
  }
  startTreatMode(...a: Parameters<E2['startTreatMode']>): ReturnType<E2['startTreatMode']> {
    return this.engine.startTreatMode(...a);
  }
  stop(...a: Parameters<E2['stop']>): ReturnType<E2['stop']> {
    return this.engine.stop(...a);
  }
  stopTreatMode(...a: Parameters<E2['stopTreatMode']>): ReturnType<E2['stopTreatMode']> {
    return this.engine.stopTreatMode(...a);
  }
  triggerBoopDemo(...a: Parameters<E2['triggerBoopDemo']>): ReturnType<E2['triggerBoopDemo']> {
    return this.engine.triggerBoopDemo(...a);
  }
  /** Duration in **milliseconds** (Facade unit). Omitted ⇒ the engine’s own default. */
  triggerChinScratchDemo(durationMs?: Ms): void {
    this.engine.triggerChinScratchDemo(durationMs);
  }
  triggerCrossDemo(...a: Parameters<E2['triggerCrossDemo']>): ReturnType<E2['triggerCrossDemo']> {
    return this.engine.triggerCrossDemo(...a);
  }
  /** Duration in **milliseconds** (Facade unit). Omitted ⇒ the engine’s own default. */
  triggerCuriousDemo(durationMs?: Ms): void {
    this.engine.triggerCuriousDemo(durationMs);
  }
  /** Duration in **milliseconds** (Facade unit). Omitted ⇒ the engine’s own default. */
  triggerDizzyDemo(durationMs?: Ms): void {
    this.engine.triggerDizzyDemo(durationMs);
  }
  triggerDozeDemo(...a: Parameters<E2['triggerDozeDemo']>): ReturnType<E2['triggerDozeDemo']> {
    return this.engine.triggerDozeDemo(...a);
  }
  triggerGroomDemo(...a: Parameters<E2['triggerGroomDemo']>): ReturnType<E2['triggerGroomDemo']> {
    return this.engine.triggerGroomDemo(...a);
  }
  /** Duration in **milliseconds** (Facade unit). Omitted ⇒ the engine’s own default. */
  triggerHappyDemo(durationMs?: Ms): void {
    this.engine.triggerHappyDemo(durationMs);
  }
  triggerKneadDemo(...a: Parameters<E2['triggerKneadDemo']>): ReturnType<E2['triggerKneadDemo']> {
    return this.engine.triggerKneadDemo(...a);
  }
  /** Duration in **milliseconds** (Facade unit). Omitted ⇒ the engine’s own default. */
  triggerScruffDemo(durationMs?: Ms): void {
    this.engine.triggerScruffDemo(durationMs);
  }
  triggerSleepDemo(...a: Parameters<E2['triggerSleepDemo']>): ReturnType<E2['triggerSleepDemo']> {
    return this.engine.triggerSleepDemo(...a);
  }
  triggerStretchDemo(...a: Parameters<E2['triggerStretchDemo']>): ReturnType<E2['triggerStretchDemo']> {
    return this.engine.triggerStretchDemo(...a);
  }
  triggerTailPatDemo(...a: Parameters<E2['triggerTailPatDemo']>): ReturnType<E2['triggerTailPatDemo']> {
    return this.engine.triggerTailPatDemo(...a);
  }
  /** 拍板 11 (P1/B5): wag, duration in ms. */
  triggerWagDemo(durationMs?: Ms): void {
    this.engine.triggerWagDemo(durationMs);
  }
  triggerTailPokeDemo(...a: Parameters<E2['triggerTailPokeDemo']>): ReturnType<E2['triggerTailPokeDemo']> {
    return this.engine.triggerTailPokeDemo(...a);
  }
  triggerWakeDemo(...a: Parameters<E2['triggerWakeDemo']>): ReturnType<E2['triggerWakeDemo']> {
    return this.engine.triggerWakeDemo(...a);
  }
  triggerYawnDemo(...a: Parameters<E2['triggerYawnDemo']>): ReturnType<E2['triggerYawnDemo']> {
    return this.engine.triggerYawnDemo(...a);
  }
  updateDragVelocity(...a: Parameters<E2['updateDragVelocity']>): ReturnType<E2['updateDragVelocity']> {
    return this.engine.updateDragVelocity(...a);
  }
}

/** Facade over the 3D (three.js) engine. */
export class PetHost3D {
  readonly kind = '3d' as const;
  readonly engine: KuroCatEngine3D;

  constructor(engine: KuroCatEngine3D) {
    this.engine = engine;
  }

  addOrbitDelta(...a: Parameters<E3['addOrbitDelta']>): ReturnType<E3['addOrbitDelta']> {
    return this.engine.addOrbitDelta(...a);
  }
  applyRemotePet(...a: Parameters<E3['applyRemotePet']>): ReturnType<E3['applyRemotePet']> {
    return this.engine.applyRemotePet(...a);
  }
  applyRemoteTap(...a: Parameters<E3['applyRemoteTap']>): ReturnType<E3['applyRemoteTap']> {
    return this.engine.applyRemoteTap(...a);
  }
  callCatByName(...a: Parameters<E3['callCatByName']>): ReturnType<E3['callCatByName']> {
    return this.engine.callCatByName(...a);
  }
  cancelHandover(...a: Parameters<E3['cancelHandover']>): ReturnType<E3['cancelHandover']> {
    return this.engine.cancelHandover(...a);
  }
  dispose(...a: Parameters<E3['dispose']>): ReturnType<E3['dispose']> {
    return this.engine.dispose(...a);
  }
  getPeekEdge(...a: Parameters<E3['getPeekEdge']>): ReturnType<E3['getPeekEdge']> {
    return this.engine.getPeekEdge(...a);
  }
  getSleepStatus(...a: Parameters<E3['getSleepStatus']>): ReturnType<E3['getSleepStatus']> {
    return this.engine.getSleepStatus(...a);
  }
  getTreatStatus(...a: Parameters<E3['getTreatStatus']>): ReturnType<E3['getTreatStatus']> {
    return this.engine.getTreatStatus(...a);
  }
  hitTestCatZoneAtClientPoint(...a: Parameters<E3['hitTestCatZoneAtClientPoint']>): ReturnType<E3['hitTestCatZoneAtClientPoint']> {
    return this.engine.hitTestCatZoneAtClientPoint(...a);
  }
  hitTestKeyAtClientPoint(...a: Parameters<E3['hitTestKeyAtClientPoint']>): ReturnType<E3['hitTestKeyAtClientPoint']> {
    return this.engine.hitTestKeyAtClientPoint(...a);
  }
  hitTestNameTagAtClientPoint(...a: Parameters<E3['hitTestNameTagAtClientPoint']>): ReturnType<E3['hitTestNameTagAtClientPoint']> {
    return this.engine.hitTestNameTagAtClientPoint(...a);
  }
  isContextLost(...a: Parameters<E3['isContextLost']>): ReturnType<E3['isContextLost']> {
    return this.engine.isContextLost(...a);
  }
  isHandoverActive(...a: Parameters<E3['isHandoverActive']>): ReturnType<E3['isHandoverActive']> {
    return this.engine.isHandoverActive(...a);
  }
  onCatTapAtClientPoint(...a: Parameters<E3['onCatTapAtClientPoint']>): ReturnType<E3['onCatTapAtClientPoint']> {
    return this.engine.onCatTapAtClientPoint(...a);
  }
  get onDeepSleep(): E3['onDeepSleep'] {
    return this.engine.onDeepSleep;
  }
  set onDeepSleep(v: E3['onDeepSleep']) {
    this.engine.onDeepSleep = v;
  }
  onDesktopStageCancelled(...a: Parameters<E3['onDesktopStageCancelled']>): ReturnType<E3['onDesktopStageCancelled']> {
    return this.engine.onDesktopStageCancelled(...a);
  }
  onGamepadState(...a: Parameters<E3['onGamepadState']>): ReturnType<E3['onGamepadState']> {
    return this.engine.onGamepadState(...a);
  }
  onGlobalMouseMove(...a: Parameters<E3['onGlobalMouseMove']>): ReturnType<E3['onGlobalMouseMove']> {
    return this.engine.onGlobalMouseMove(...a);
  }
  get onInteractionSync(): E3['onInteractionSync'] {
    return this.engine.onInteractionSync;
  }
  set onInteractionSync(v: E3['onInteractionSync']) {
    this.engine.onInteractionSync = v;
  }
  onKeyDown(...a: Parameters<E3['onKeyDown']>): ReturnType<E3['onKeyDown']> {
    return this.engine.onKeyDown(...a);
  }
  onKeyUp(...a: Parameters<E3['onKeyUp']>): ReturnType<E3['onKeyUp']> {
    return this.engine.onKeyUp(...a);
  }
  onMouseDown(...a: Parameters<E3['onMouseDown']>): ReturnType<E3['onMouseDown']> {
    return this.engine.onMouseDown(...a);
  }
  onMouseUp(...a: Parameters<E3['onMouseUp']>): ReturnType<E3['onMouseUp']> {
    return this.engine.onMouseUp(...a);
  }
  onMouseWheel(...a: Parameters<E3['onMouseWheel']>): ReturnType<E3['onMouseWheel']> {
    return this.engine.onMouseWheel(...a);
  }
  onNameTagPointerMove(...a: Parameters<E3['onNameTagPointerMove']>): ReturnType<E3['onNameTagPointerMove']> {
    return this.engine.onNameTagPointerMove(...a);
  }
  onPointerMove(...a: Parameters<E3['onPointerMove']>): ReturnType<E3['onPointerMove']> {
    return this.engine.onPointerMove(...a);
  }
  onPrivacyTyping(...a: Parameters<E3['onPrivacyTyping']>): ReturnType<E3['onPrivacyTyping']> {
    return this.engine.onPrivacyTyping(...a);
  }
  onTrackpad(...a: Parameters<E3['onTrackpad']>): ReturnType<E3['onTrackpad']> {
    return this.engine.onTrackpad(...a);
  }
  get onTreatUpdate(): E3['onTreatUpdate'] {
    return this.engine.onTreatUpdate;
  }
  set onTreatUpdate(v: E3['onTreatUpdate']) {
    this.engine.onTreatUpdate = v;
  }
  onWindowCursor(...a: Parameters<E3['onWindowCursor']>): ReturnType<E3['onWindowCursor']> {
    return this.engine.onWindowCursor(...a);
  }
  resetOrbit(...a: Parameters<E3['resetOrbit']>): ReturnType<E3['resetOrbit']> {
    return this.engine.resetOrbit(...a);
  }
  resize(...a: Parameters<E3['resize']>): ReturnType<E3['resize']> {
    return this.engine.resize(...a);
  }
  setCatSkin(...a: Parameters<E3['setCatSkin']>): ReturnType<E3['setCatSkin']> {
    return this.engine.setCatSkin(...a);
  }
  setChromaKeyBg(...a: Parameters<E3['setChromaKeyBg']>): ReturnType<E3['setChromaKeyBg']> {
    return this.engine.setChromaKeyBg(...a);
  }
  setCollar(...a: Parameters<E3['setCollar']>): ReturnType<E3['setCollar']> {
    return this.engine.setCollar(...a);
  }
  setDragging(...a: Parameters<E3['setDragging']>): ReturnType<E3['setDragging']> {
    return this.engine.setDragging(...a);
  }
  setEyeGazeMode(...a: Parameters<E3['setEyeGazeMode']>): ReturnType<E3['setEyeGazeMode']> {
    return this.engine.setEyeGazeMode(...a);
  }
  setFpsCap(...a: Parameters<E3['setFpsCap']>): ReturnType<E3['setFpsCap']> {
    return this.engine.setFpsCap(...a);
  }
  setGameActive(...a: Parameters<E3['setGameActive']>): ReturnType<E3['setGameActive']> {
    return this.engine.setGameActive(...a);
  }
  setGamepadActive(...a: Parameters<E3['setGamepadActive']>): ReturnType<E3['setGamepadActive']> {
    return this.engine.setGamepadActive(...a);
  }
  setHeadphones(...a: Parameters<E3['setHeadphones']>): ReturnType<E3['setHeadphones']> {
    return this.engine.setHeadphones(...a);
  }
  setKeyboardConfig(...a: Parameters<E3['setKeyboardConfig']>): ReturnType<E3['setKeyboardConfig']> {
    return this.engine.setKeyboardConfig(...a);
  }
  setNameTag(...a: Parameters<E3['setNameTag']>): ReturnType<E3['setNameTag']> {
    return this.engine.setNameTag(...a);
  }
  setPeekEdge(...a: Parameters<E3['setPeekEdge']>): ReturnType<E3['setPeekEdge']> {
    return this.engine.setPeekEdge(...a);
  }
  setPeekPreview(...a: Parameters<E3['setPeekPreview']>): ReturnType<E3['setPeekPreview']> {
    return this.engine.setPeekPreview(...a);
  }
  setPrivacyMode(...a: Parameters<E3['setPrivacyMode']>): ReturnType<E3['setPrivacyMode']> {
    return this.engine.setPrivacyMode(...a);
  }
  setRenderScale(...a: Parameters<E3['setRenderScale']>): ReturnType<E3['setRenderScale']> {
    return this.engine.setRenderScale(...a);
  }
  setRenderStyle(...a: Parameters<E3['setRenderStyle']>): ReturnType<E3['setRenderStyle']> {
    return this.engine.setRenderStyle(...a);
  }
  setTabletActive(...a: Parameters<E3['setTabletActive']>): ReturnType<E3['setTabletActive']> {
    return this.engine.setTabletActive(...a);
  }
  setTailKeyConfig(...a: Parameters<E3['setTailKeyConfig']>): ReturnType<E3['setTailKeyConfig']> {
    return this.engine.setTailKeyConfig(...a);
  }
  setTrackpad(...a: Parameters<E3['setTrackpad']>): ReturnType<E3['setTrackpad']> {
    return this.engine.setTrackpad(...a);
  }
  setTreatAutoDemo(...a: Parameters<E3['setTreatAutoDemo']>): ReturnType<E3['setTreatAutoDemo']> {
    return this.engine.setTreatAutoDemo(...a);
  }
  setTreatFlavor(...a: Parameters<E3['setTreatFlavor']>): ReturnType<E3['setTreatFlavor']> {
    return this.engine.setTreatFlavor(...a);
  }
  setTreatPointer(...a: Parameters<E3['setTreatPointer']>): ReturnType<E3['setTreatPointer']> {
    return this.engine.setTreatPointer(...a);
  }
  get showKeyBubbles(): E3['showKeyBubbles'] {
    return this.engine.showKeyBubbles;
  }
  set showKeyBubbles(v: E3['showKeyBubbles']) {
    this.engine.showKeyBubbles = v;
  }
  start(...a: Parameters<E3['start']>): ReturnType<E3['start']> {
    return this.engine.start(...a);
  }
  startTreatMode(...a: Parameters<E3['startTreatMode']>): ReturnType<E3['startTreatMode']> {
    return this.engine.startTreatMode(...a);
  }
  stop(...a: Parameters<E3['stop']>): ReturnType<E3['stop']> {
    return this.engine.stop(...a);
  }
  stopTreatMode(...a: Parameters<E3['stopTreatMode']>): ReturnType<E3['stopTreatMode']> {
    return this.engine.stopTreatMode(...a);
  }
  transitionToSkin(...a: Parameters<E3['transitionToSkin']>): ReturnType<E3['transitionToSkin']> {
    return this.engine.transitionToSkin(...a);
  }
  triggerBoopDemo(...a: Parameters<E3['triggerBoopDemo']>): ReturnType<E3['triggerBoopDemo']> {
    return this.engine.triggerBoopDemo(...a);
  }
  /** Duration in **milliseconds** (Facade unit); converted to the 3D engine’s seconds here. Omitted ⇒ the engine’s own default. */
  triggerChinScratchDemo(durationMs?: Ms): void {
    this.engine.triggerChinScratchDemo(durationMs === undefined ? undefined : durationMs / 1000);
  }
  triggerCrossDemo(...a: Parameters<E3['triggerCrossDemo']>): ReturnType<E3['triggerCrossDemo']> {
    return this.engine.triggerCrossDemo(...a);
  }
  /** Duration in **milliseconds** (Facade unit); converted to the 3D engine’s seconds here. Omitted ⇒ the engine’s own default. */
  triggerCuriousDemo(durationMs?: Ms): void {
    this.engine.triggerCuriousDemo(durationMs === undefined ? undefined : durationMs / 1000);
  }
  /** Duration in **milliseconds** (Facade unit); converted to the 3D engine’s seconds here. Omitted ⇒ the engine’s own default. */
  triggerDizzyDemo(durationMs?: Ms): void {
    this.engine.triggerDizzyDemo(durationMs === undefined ? undefined : durationMs / 1000);
  }
  triggerDozeDemo(...a: Parameters<E3['triggerDozeDemo']>): ReturnType<E3['triggerDozeDemo']> {
    return this.engine.triggerDozeDemo(...a);
  }
  triggerGroomDemo(...a: Parameters<E3['triggerGroomDemo']>): ReturnType<E3['triggerGroomDemo']> {
    return this.engine.triggerGroomDemo(...a);
  }
  /** Duration in **milliseconds** (Facade unit); converted to the 3D engine’s seconds here. Omitted ⇒ the engine’s own default. */
  triggerHappyDemo(durationMs?: Ms): void {
    this.engine.triggerHappyDemo(durationMs === undefined ? undefined : durationMs / 1000);
  }
  triggerKneadDemo(...a: Parameters<E3['triggerKneadDemo']>): ReturnType<E3['triggerKneadDemo']> {
    return this.engine.triggerKneadDemo(...a);
  }
  /** Duration in **milliseconds** (Facade unit); converted to the 3D engine’s seconds here. Omitted ⇒ the engine’s own default. */
  triggerScruffDemo(durationMs?: Ms): void {
    this.engine.triggerScruffDemo(durationMs === undefined ? undefined : durationMs / 1000);
  }
  triggerSleepDemo(...a: Parameters<E3['triggerSleepDemo']>): ReturnType<E3['triggerSleepDemo']> {
    return this.engine.triggerSleepDemo(...a);
  }
  triggerStretchDemo(...a: Parameters<E3['triggerStretchDemo']>): ReturnType<E3['triggerStretchDemo']> {
    return this.engine.triggerStretchDemo(...a);
  }
  triggerTailPatDemo(...a: Parameters<E3['triggerTailPatDemo']>): ReturnType<E3['triggerTailPatDemo']> {
    return this.engine.triggerTailPatDemo(...a);
  }
  /** 拍板 11 (P1/B5): wag, duration in **milliseconds** (Facade unit); converted to seconds here. */
  triggerWagDemo(durationMs?: Ms): void {
    this.engine.triggerWagDemo(durationMs === undefined ? undefined : durationMs / 1000);
  }
  triggerTailPokeDemo(...a: Parameters<E3['triggerTailPokeDemo']>): ReturnType<E3['triggerTailPokeDemo']> {
    return this.engine.triggerTailPokeDemo(...a);
  }
  triggerWakeDemo(...a: Parameters<E3['triggerWakeDemo']>): ReturnType<E3['triggerWakeDemo']> {
    return this.engine.triggerWakeDemo(...a);
  }
  triggerYawnDemo(...a: Parameters<E3['triggerYawnDemo']>): ReturnType<E3['triggerYawnDemo']> {
    return this.engine.triggerYawnDemo(...a);
  }
  updateDragVelocity(...a: Parameters<E3['updateDragVelocity']>): ReturnType<E3['updateDragVelocity']> {
    return this.engine.updateDragVelocity(...a);
  }
}

/** Either Facade. Members present on both halves can be called on the union. */
export type PetHost = PetHost2D | PetHost3D;

// Compile-time check: both halves cover the Facade subset drafted in ./types.ts.
type _Covers<T extends PetHostFacadeSubset> = T;
export type _PetHost2DCoversFacade = _Covers<PetHost2D>;
export type _PetHost3DCoversFacade = _Covers<PetHost3D>;
