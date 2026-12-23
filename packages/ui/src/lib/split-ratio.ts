/*
 * The share of a SplitPane's start pane (0 to 1), pure: shared by the
 * component (drag, keys) and the app's cookie (apps/web preferences.ts).
 */

/** Neither pane gets less than a quarter. */
export const SPLIT_MIN = 0.25;
export const SPLIT_MAX = 0.75;
/** One arrow key press. */
export const SPLIT_STEP = 0.02;

/**
 * A ratio inside SPLIT_MIN..SPLIT_MAX, rounded to four places (no
 * floating point noise in the cookie or in aria-valuenow); NaN gives an
 * even split.
 */
export function clampRatio(value: number): number {
  if (Number.isNaN(value)) return 0.5;
  const clamped = Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, value));
  return Math.round(clamped * 10_000) / 10_000;
}

/**
 * The ratio after a key on the divider: the arrow keys move it by a step
 * (left to right only, like the admin interface), Home and End to the
 * limits; any other key leaves it.
 */
export function ratioAfterKey(ratio: number, key: string): number {
  switch (key) {
    case "ArrowLeft":
      return clampRatio(ratio - SPLIT_STEP);
    case "ArrowRight":
      return clampRatio(ratio + SPLIT_STEP);
    case "Home":
      return SPLIT_MIN;
    case "End":
      return SPLIT_MAX;
    default:
      return ratio;
  }
}

/*
 * A pane's width in px (StageFrame's inspector): the same divider, its
 * value a width instead of a share.
 */

/** One arrow key press on a width divider, in px. */
export const WIDTH_STEP = 16;

/**
 * A width inside `limits` (`[min, max]`), in whole px; NaN gives the
 * minimum.
 */
export function clampWidth(
  px: number,
  limits: readonly [number, number],
): number {
  const [min, max] = limits;
  if (Number.isNaN(px)) return min;
  return Math.round(Math.min(max, Math.max(min, px)));
}

/**
 * The width after a key on the divider at a pane's start edge (the pane
 * at the end of a frame, such as an inspector): the divider follows the
 * arrow, so ArrowLeft widens the pane by a step and ArrowRight narrows
 * it; Home and End go to the limits (the narrowest and the widest pane,
 * as `aria-valuenow` counts); any other key leaves it.
 */
export function widthAfterKey(
  px: number,
  key: string,
  limits: readonly [number, number],
  step: number = WIDTH_STEP,
): number {
  switch (key) {
    case "ArrowLeft":
      return clampWidth(px + step, limits);
    case "ArrowRight":
      return clampWidth(px - step, limits);
    case "Home":
      return limits[0];
    case "End":
      return limits[1];
    default:
      return px;
  }
}
