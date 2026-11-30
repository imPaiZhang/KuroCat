/**
 * Brain tuning shared by the 2D and 3D pet (P1 / B5, notes/decisions-pending-v0.md).
 *
 * One number per decided rule, so 2D and 3D cannot drift apart again. All times are milliseconds
 * (the Facade unit); the 3D engine still keeps its clock in seconds and divides by 1000 at the use site.
 */

/** 拍板 12: default duration of the curious ("laser pointer") demo, 2D and 3D. */
export const CURIOUS_DEFAULT_MS = 3500;

/** 拍板 10: idle time before the pet falls asleep — embedded (托管/宿主嵌入) 20 s, desktop 28 s. */
export const SLEEP_AFTER_MS = { embedded: 20_000, desktop: 28_000 } as const;
export const sleepAfterMs = (embedded: boolean): number => (embedded ? SLEEP_AFTER_MS.embedded : SLEEP_AFTER_MS.desktop);

/**
 * 拍板 14 / 16: the peek amount the Brain hands out is capped at 1.0 (the 2D cap). The Brain keeps its
 * internal spring value as it is (it may overshoot to 1.06 on the bounce); only the published parameter
 * — `BrainFrame.params.peek.amount`, and the 3D engine's reads of it — are clamped.
 */
export const PEEK_PARAM_MAX = 1.0;
export const peekParamAmount = (stored: number): number => Math.max(0, Math.min(PEEK_PARAM_MAX, stored));

/**
 * 拍板 7: "actively using the mouse" window after the last pointer move. Per character pack
 * (descriptor brainTuning.mouseBusyMs in B6): procedural cat 320 ms, 大肥鱼 sprite 900 ms.
 * Holding a button counts; in 3D a trackpad contact counts too.
 */
export const MOUSE_BUSY_MS = { cat: 320, sprite: 900 } as const;
