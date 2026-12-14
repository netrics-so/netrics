/**
 * The widths (rem) at which a cut DataTable may change its layout (README
 * "Column widths"): every rem from 16 to 120. A table names two of them
 * on its frame, a CSS container (`container-name: dt-s-<n> dt-d-<n>`):
 * below dt-s it stacks its rows, below dt-d its low priority columns
 * give way. styles.css has one rule per step that flips the layout
 * switches; a test keeps it in step with this list. A table's need is
 * rounded up to the next step, so it decides within a rem of its need,
 * never late. A table that needs more than 120 rem is laid out as if it
 * needed 120 (DataTable logs an error in development: use
 * overflow="scroll" for such a grid).
 */
export const TABLE_WIDTH_MIN = 16;
export const TABLE_WIDTH_MAX = 120;

export const TABLE_WIDTH_STEPS: readonly number[] = Array.from(
  { length: TABLE_WIDTH_MAX - TABLE_WIDTH_MIN + 1 },
  (_, index) => TABLE_WIDTH_MIN + index,
);

/** The first step at or above `rem` (the last one for wider tables). */
export function tableWidthStep(rem: number): number {
  return Math.min(
    TABLE_WIDTH_MAX,
    Math.max(TABLE_WIDTH_MIN, Math.ceil(rem - 1e-9)),
  );
}

/**
 * The widths (rem) under which a stacked row puts its status chip below
 * the name instead of beside it (#1180): every rem from 16 to 40. A table
 * with a status column names one of them on its frame (`dt-n-<n>`, from
 * layoutWidths: what its name and its widest chip need side by side);
 * styles.css has one rule per step. Under 16 rem (a 256 px frame) every
 * chip goes below; a table that needs more than 40 rem side by side puts
 * its chips below on every frame under 40 rem.
 */
export const NARROW_WIDTH_MIN = 16;
export const NARROW_WIDTH_MAX = 40;

export const NARROW_WIDTH_STEPS: readonly number[] = Array.from(
  { length: NARROW_WIDTH_MAX - NARROW_WIDTH_MIN + 1 },
  (_, index) => NARROW_WIDTH_MIN + index,
);

/** The first step at or above `rem`, within 16 to 40. */
export function narrowWidthStep(rem: number): number {
  return Math.min(
    NARROW_WIDTH_MAX,
    Math.max(NARROW_WIDTH_MIN, Math.ceil(rem - 1e-9)),
  );
}
