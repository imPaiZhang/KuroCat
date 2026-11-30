/**
 * Brain tuning shared by the 2D and 3D pet (P1 / B5, notes/decisions-pending-v0.md).
 *
 * One number per decided rule, so 2D and 3D cannot drift apart again. All times are milliseconds
 * (the Facade unit); the 3D engine still keeps its clock in seconds and divides by 1000 at the use site.
 */

/** 拍板 12: default duration of the curious ("laser pointer") demo, 2D and 3D. */
export const CURIOUS_DEFAULT_MS = 3500;
