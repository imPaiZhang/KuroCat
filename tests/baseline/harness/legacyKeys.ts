/**
 * Legacy own-field order of the 2D engine (KuroCatEngine as of main@cc7a19b, i.e. B2 — the
 * layout the recorded baseline hashes were taken against).
 *
 * From P1/B3 on, parts of that state live in sub-objects (Scene2D in B3; Brain in B4 …).
 * The per-frame state hash must stay bit-identical for "搬家" batches, so the capture
 * re-assembles a *legacy view*: each key below is read from the engine if it still owns it,
 * otherwise from the first sub-object that does (see captureState in state.ts).
 * Generated from the class field declarations (base PetRuntimeHost fields first; ES2022
 * define-semantics class fields → own-property creation order). Do not edit by hand.
 */
export const LEGACY_KEYS_2D: readonly string[] = [
  'clock', 'rng', 'timers', 'canvas', 'ctx', 'rafId', 'idleFrameTimer', 'pacingTier', 'directRafPrevMs',
  'lastRenderMs', 'lastRenderPerfMs', 'vsyncMs', 'vsyncSamples', 'highRefreshHits', 'gameActive',
  'kbCacheCanvas', 'kbCacheKey', 'lastActionAt', 'lastAmbientAt', 'lastTime', 'elapsed', 'showKeyBubbles',
  'privacyMode', 'onAfterRender', 'catBreed', 'customSkin', 'whiteKeyboard', 'pad', 'padWidth',
  'keyboardLayout', 'keyboardOrientation', 'tailKeyMode', 'tailKeyIdSet', 'tailPickerActive',
  'tailPickerSelection', 'tailPickerHoverId', 'renderScale', 'chromaKeyBg', 'embedded', 'dafeiyu',
  'nameTag2d', 'catTail', 'tailCrossLeft', 'privacyClose', 'privacyTypingAt', 'lastMouseNX',
  'hasGlobalScreenCursor', 'eyeGazeMode', 'lastDt', 'onTreatUpdate', 'treatActive', 'treatFlavor',
  'treatPhase', 'treatAmount', 'treatFedCount', 'treatAutoDemo', 'treatAutoStartMs', 'treatSqueezing',
  'treatHasPointer', 'treatPointerClientX', 'treatPointerClientY', 'treatTipX', 'treatTipY', 'treatGoalX',
  'treatGoalY', 'treatNearTime', 'treatSwatUntil', 'treatSwatSide', 'treatAfterglowUntil', 'treatLickAmt',
  'treatBlissAmt', 'treatImpatientAmt', 'treatPopScale', 'treatLickPhase', 'treatPawBouncePhase',
  'treatSniffPhase', 'treatLastLickCycle', 'treatNextHeartAt', 'treatLastEmitMs', 'logicalW', 'logicalH',
  'catCenterX', 'catTopY', 'catBaseY', 'catHeight', 'kbCenterX', 'kbCenterY', 'kbWidth', 'kbHeight',
  'kbTiltRad', 'mouseVisible', 'tabletActive', 'gamepadActive', 'gpTarget', 'gpSmLx', 'gpSmLy', 'gpSmRx',
  'gpSmRy', 'gpSmLt', 'gpSmRt', 'gpBtnAnim', 'gpLastButtons', 'gpLastLtActive', 'gpLastRtActive',
  'gpLastInputAt', 'gpInputLive', 'gpBounce', 'gpTapL', 'gpTapR', 'gpTailWasActive', 'gpTailLastTargetKey',
  'gpClock', 'tabletPenX', 'tabletPenY', 'tabletTargetPenX', 'tabletTargetPenY', 'tabletStrokes',
  'tabletWasDrawing', 'mouseBaseX', 'mouseBaseY', 'mouseOffsetX', 'mouseOffsetY', 'mouseTargetOffsetX',
  'mouseTargetOffsetY', 'mouseLeftDown', 'mouseRightDown', 'mouseMiddleDown', 'mouseDownAt',
  'mouseLeftPress', 'mouseRightPress', 'mouseMiddlePress', 'lastMouseClickAt', 'mouseScrollFlash',
  'lastMouseMoveAt', 'lastMouseNY', 'lastCursorEyeAt', 'mouseBadges', 'cursorRelX', 'cursorRelY',
  'hasPointerPosition', 'cursorOverCat', 'eyeLookX', 'eyeLookY', 'faceTurnX', 'eyeXSpring', 'eyeYSpring',
  'earPerkSpring', 'headTiltSpring', 'faceTurnSpring', 'spineLeanSpring', 'hunchSpring', 'squashSpring',
  'curiousSpring', 'crossSpring', 'deskHopSpring', 'headsetSpring', 'scruffSpring', 'scruffSwingSpring',
  'tailRecoilSpring', 'peekSpring', 'peekHoverSpring', 'headphonesOn', 'lastInputAt', 'asleep',
  'sleepAmount', 'breathPhase', 'tailDriftPhase', 'wakeAt', 'nextZAt', 'pointerSamples',
  'lastPointerSampleX', 'lastPointerSampleY', 'lastPointerSampleAt', 'curiousUntil', 'curiousAmount',
  'annoy', 'lastPokeAt', 'isCross', 'crossSince', 'crossAmount', 'crossHuffDir', 'thumpPhase', 'thumpLift',
  'thumpLash', 'lastSlamAt', 'deskHopY', 'idleAct', 'nextIdleActAt', 'fxParticles', 'dozeLidClose',
  'dozeNod', 'dozeJoltFired', 'yawnAmount', 'stretchAmount', 'groomAmount', 'groomLickAmount',
  'groomEarPressLeft', 'groomEarPressRight', 'groomSparkleSpawned', 'kneadAmount', 'kneadPhase',
  'hadHeartyPet', 'petEndedAt', 'yawnDoneThisIdle', 'dozeDoneThisIdle', 'isDragging', 'scruffDemoUntil',
  'scruffAmount', 'scruffSwing', 'scruffDragVelX', 'dizzyUntil', 'dizzyAmount', 'dizzyPhase',
  'dizzyWobblePhase', 'dizzyStarPhase', 'lastDizzySfxAt', 'scruffShakeXDir', 'scruffShakeXOpp',
  'scruffShakeXTimes', 'scruffShakeYDir', 'scruffShakeYOpp', 'scruffShakeYTimes', 'scruffShakeLastAt',
  'boopStartAt', 'boopUntil', 'boopAmount', 'boopCrossEye', 'boopSneezeFired', 'boopShake',
  'chinScratchEnergy', 'chinAmount', 'nextHeartAt', 'tailRecoil', 'tailGlanceUntil', 'tailGlanceAmount',
  'tailPokeTimes', 'tailLastPokePts', 'tailLastPokeAt', 'tailYowlStartAt', 'tailYowlAmount', 'tailYowlWidth',
  'liveTailCurvePts', 'peekEdge', 'peekPreviewEdge', 'peekVisualEdge', 'peekAmount', 'peekHover',
  'peekTransform', 'spineLean', 'headTilt', 'typingHunch', 'typingSway', 'typingSwayVel',
  'typingGroovePhase', 'lastKeyBias', 'strikeRock', 'strikeRockVel', 'bodyBob', 'kbBounce', 'nextBlinkAt',
  'blinkProgress', 'isBlinking', 'lastPetCursorX', 'lastPetCursorY', 'petAnchorX', 'petAnchorY',
  'petStrokeDirX', 'petStrokeDirY', 'petStrokeTravel', 'petReverseTravel', 'petStrokeCount', 'lastPetMoveAt',
  'petEnergy', 'squintAmount', 'earTwitchLeft', 'earTwitchRight', 'recentKeyTimes', 'typingEnergy',
  'lastAnyKeyAt', 'leftPaw', 'rightPaw', 'lastSpacePaw', 'heldKeys', 'catTailHeldAt', 'keyAnims', 'bubbles',
  'nextBubbleId', 'fpsCap', 'sleepTrimSent', 'onDeepSleep', 'onInteractionSync', 'renderFrame',
];
