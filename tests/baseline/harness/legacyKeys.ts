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

/**
 * Legacy own-field order of the 3D engine (KuroCatEngine3D as of main@0fa870f = B4c, the layout the
 * recorded 3D baseline hashes were taken against). Base PetRuntimeHost fields first, then the class
 * field declarations (ES2022 define-semantics → own-property creation order). Generated from the
 * source with the TypeScript AST (P1/B5); do not edit by hand.
 *
 * P1/B5 (拍板 9) retired some 3D brain fields (the 3D petting timer + its own rub recogniser) in favour
 * of the shared 2D algorithm (src/brain/petRub.ts). `RETIRED_KEYS_3D` gives each its initial value, so
 * the legacy view still has the same keys in the same order: a unit where the old field never left its
 * initial value hashes exactly as before; a unit where it did is a rule-9 difference anyway.
 */
export const LEGACY_KEYS_3D: readonly string[] = [
  'clock', 'rng', 'timers', 'showKeyBubbles', 'privacyMode', 'canvas', 'renderer', 'scene',
  'camera', 'scene3d', 'furSystem', 'catRoot', 'homePos', 'capGeoStart', 'capGeoEnd', 'bodyGeo',
  'earGeo', 'disposed', 'bodyMesh', 'outlineSamplePts', 'currentContour', 'lastContourKey', 'tailFluffy', 'earMountX',
  'earMountY', 'earBaseTilt', 'earBaseScale', 'eyePatchRx', 'eyePatchRy', 'noseBaseY', 'mouthEnabled', 'whiskerMesh',
  'eyebrowMesh', 'noseMesh', 'mouthTube', 'blepMesh', 'eyebrowMat', 'blepMat', 'yawnGroup', 'yowlGroup',
  'lickTongueMesh', 'catShadow', 'hindPaws', 'tailHitMeshes', 'headMount', 'headsetGroup', 'headsetShaderMats', 'headsetLedMat',
  'headsetMicLedMat', 'sHeadset', 'headsetOn', 'collarGroup', 'collarMat', 'bellGroup', 'collarY', 'collarR',
  'nameTag3d', 'ears', 'eyes', 'faceGroup', 'pawMat', 'toeMat', 'lidArcMat', 'squintMat',
  'whiskerMat', 'noseMat', 'mouthMat', 'blushMat', 'tuckLineMat', 'arms', 'tailLimb', 'tailCurve',
  'tailRestPts', 'tailSleepPts', 'tailThumpPts', 'tailStretchPts', 'tailScruffPts', 'tailRecoilPts', 'angerSprite', 'dizzyStars',
  'popups', 'fxList', 'petMeshes', 'raycaster', 'sShift', 'sHunch', 'sSquash', 'sYaw',
  'sPitch', 'sRoll', 'sGazeX', 'sGazeY', 'sEars', 'sCross', 'sCurious', 'sDeskHop',
  'sScruff', 'sScruffSwing', 'sTailRecoil', 'sPeek', 'sPeekHover', 'orbitAzimuthTarget', 'orbitElevTarget', 'sOrbitAz',
  'sOrbitEl', 'camAnchor', 'currentSkin', 'privacyTypingAt', 'currentPalette', 'renderStyle', 'collarId', 'chromaKeyBg',
  'embedded', 'renderScale', 'tailKeyMode', 'tailKeyIdSet', 'bend', 'headRot', 'paws', 'tailTap',
  'rafId', 'idleTimer', 'isIdlePacing', 'lastFrameMs', 'nextActiveFrameMs', 'directRafMs', 'refreshMs', 'gameActive',
  'lastCamKey', 'elapsed', 'lastInput', 'lastKey', 'lastMouse', 'lastMouseNX', 'lastMouseNY', 'hasGlobalScreenCursor',
  'eyeGazeMode', 'cursorOverCat', 'lastCursorRelX', 'lastCursorRelY', 'leftMouseDown', 'rightMouseDown', 'cursorNdc', 'cursorActiveAt',
  'pointerSamples', 'lastSampleX', 'lastSampleY', 'lastSampleT', 'petting', 'petUntil', 'petX', 'rub',
  'petStrokePrevX', 'petStrokePrevY', 'petStrokeDirX', 'petStrokeDirY', 'petStrokeTravel', 'petStrokeCount', 'petStrokeLastT', 'squintAmt',
  'asleep', 'sleepAmt', 'wakeAt', 'nextBlink', 'nextZ', 'privacyClose', 'strokes', 'excite',
  'tailPhase', 'annoy', 'lastPoke', 'isCross', 'crossSince', 'crossHuffDir', 'thumpPhase', 'thumpLift',
  'thumpLash', 'lastSlam', 'curiousUntil', 'idleAct', 'nextIdleAct', 'dozeLidClose', 'dozeNod', 'dozeJoltFired',
  'yawnAmt', 'stretchAmt', 'groomAmt', 'groomLickAmt', 'groomEarPressL', 'groomEarPressR', 'groomSparkleFired', 'kneadAmt',
  'kneadPhase', 'hadHeartyPet', 'petEndedAt', 'yawnDoneThisIdle', 'dozeDoneThisIdle', 'isDragging', 'scruffDemoUntil', 'scruffAmt',
  'scruffSwing', 'scruffDragVelX', 'dizzyUntil', 'dizzyAmt', 'dizzyPhase', 'dizzyWobblePhase', 'dizzyStarPhase', 'lastDizzySfxAt',
  'scruffShakeXDir', 'scruffShakeXOpp', 'scruffShakeXTimes', 'scruffShakeYDir', 'scruffShakeYOpp', 'scruffShakeYTimes', 'scruffShakeLastAt', 'boopStartAt',
  'boopUntil', 'boopAmt', 'boopCrossEye', 'boopSneezeFired', 'boopShake', 'chinUntil', 'chinAmt', 'nextHeartAt',
  'tailRecoil', 'tailGlanceUntil', 'tailGlanceAmt', 'tailPokeTimes', 'tailLastPokeCurve', 'tailLastPokeAt', 'tailYowlStartAt', 'tailYowlAmt',
  'tailYowlWidth', 'peekEdge', 'peekPreviewEdge', 'peekVisualEdge', 'peekAmt', 'peekHover', 'peekHoveredNow', 'tmpV1',
  'tmpV2', 'tmpV3', 'tmpVec2', 'tmpTailAttached', 'tmpTailLoose', 'tmpTailScratch', 'tmpTailPath', 'tmpPawLocal',
  'tmpPawQuatBase', 'tmpPawQuatPriv', 'tmpPawEuler', 'tmpArmOff', 'tmpFxPos', 'tmpMat4', 'tmpPeekC1', 'tmpPeekC2',
  'tmpGpL', 'tmpGpR', 'tmpGpTail', 'gpTailTipSmooth', 'gpTailReach', 'gpTailHasPos', 'lastGamepadInput', 'gpLastButtons',
  'gpLastLtActive', 'gpLastRtActive', 'gpStickX', 'gpStickY', 'gpInputLive', 'fpsCap', 'sleepTrimSent', 'onDeepSleep',
  'onInteractionSync', 'onTreatUpdate', 'treatGroup', 'treatBodyMesh', 'treatNozzleMesh', 'treatRolledMesh', 'treatPureeMesh', 'treatBodyMat',
  'treatPureeMat', 'treatPouchTexCache', 'treatPureeTexCache', 'treatActive', 'treatFlavor', 'treatPhase', 'treatAmount', 'treatFedCount',
  'treatAutoDemo', 'treatAutoStartMs', 'treatSqueezing', 'treatHasPointer', 'treatPointerClientX', 'treatPointerClientY', 'treatNearTime', 'treatSwatUntil',
  'treatSwatSide', 'treatAfterglowUntil', 'treatLickAmt', 'treatHugAmt', 'treatBlissAmt', 'treatImpatientAmt', 'treatPopScale', 'treatLickPhase',
  'treatPawBouncePhase', 'treatSniffPhase', 'treatLastLickCycle', 'treatNextHeartAt', 'treatLastEmitMs', 'treatPos', 'treatGoalPos', 'treatMouthWorld',
  'treatDirVec', 'treatGripL', 'treatGripR', 'treatPlane', 'treatHit', 'treatNdc', 'treatQuat', 'treatXAxis',
  'desktopStage', 'viewportSize', 'film', 'handleContextRestored', 'renderFrame',
];

export const RETIRED_KEYS_3D: Readonly<Record<string, unknown>> = {
  petting: false,
  petUntil: -100,
  petStrokePrevX: null,
  petStrokePrevY: null,
  petStrokeDirX: 0,
  petStrokeDirY: 0,
  petStrokeTravel: 0,
  petStrokeCount: 0,
  petStrokeLastT: -100,
  hadHeartyPet: false,
  petEndedAt: -100,
  chinUntil: -100,
};
