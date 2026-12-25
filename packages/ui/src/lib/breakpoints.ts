/**
 * The layout breakpoints in px (ADR 0033 section 3), the only screens of the
 * Tailwind theme (styles.css, which a test keeps in step with this). Tailwind
 * variants are mobile first: `phone:` applies from 720 px up, `max-phone:`
 * below it, which is the phone layout.
 */
export const BREAKPOINTS = {
  phone: 720,
  compact: 900,
  narrow: 1020,
  wide: 1280,
  /** The stage frame's wide panels (StageFrame: the 208 px rail, the resizable inspector). */
  xwide: 1440,
} as const;

export type Breakpoint = keyof typeof BREAKPOINTS;

/**
 * The least window height an editor that needs room works in (the
 * Studio): lower, or narrower than `phone`, it shows its review mode
 * (the `review:` variant of styles.css).
 */
export const REVIEW_HEIGHT = 540;

/**
 * The window such an editor needs, as a media query: from `phone` wide and
 * `REVIEW_HEIGHT` high. The `review:` variant is its negation.
 */
export const EDITING_QUERY = `(min-width: ${BREAKPOINTS.phone}px) and (min-height: ${REVIEW_HEIGHT}px)`;
