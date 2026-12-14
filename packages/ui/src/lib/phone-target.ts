/**
 * How a Button or IconButton reaches a finger's 44 px target below the
 * phone breakpoint (720 px, #1185):
 *
 * - "size" (the default): the control itself is at least 44 px there
 *   (an IconButton 44 × 44, a Button, small or not, at least 44 high).
 * - "area": the control keeps its visible size (a dense table row's
 *   40 px menu button); only its tap area grows.
 *
 * Either way a pseudo-element centred on the control, at least 44 × 44 px
 * and as large as the control, takes the taps below 720 px: the whole
 * square around a round button, its corners included, reaches it.
 */
export type PhoneTarget = "size" | "area";

/** The tap area: the control's ::after, below 720 px. */
export const TAP_AREA =
  "relative max-phone:after:absolute max-phone:after:top-1/2 max-phone:after:left-1/2 " +
  "max-phone:after:size-full max-phone:after:min-h-11 max-phone:after:min-w-11 " +
  "max-phone:after:-translate-x-1/2 max-phone:after:-translate-y-1/2";

/** The data attribute that marks an "area" target (none for "size"). */
export const phoneTargetAttribute = (phoneTarget: PhoneTarget) =>
  phoneTarget === "area" ? "area" : undefined;
