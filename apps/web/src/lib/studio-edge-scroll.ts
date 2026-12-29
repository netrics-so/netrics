/*
 * Scrolling a list while something is dragged in it (the slides rail's
 * reorder): near the list's top or bottom edge the list scrolls toward
 * that edge, faster the closer the pointer is, so a slide can be taken
 * to a row that is out of sight. Pure; the hook moves the list.
 */

/** How near the edge (px) the scroll starts. */
export const EDGE_SCROLL_ZONE = 40;

/** The most it scrolls per frame (px), with the pointer at or past the edge. */
export const EDGE_SCROLL_MAX_STEP = 16;

/**
 * How far to scroll this frame for a pointer at `y` in a list showing
 * `top` to `bottom` (client px): negative toward the top, positive toward
 * the bottom, 0 away from both edges. Integral, at least 1 inside a zone.
 */
export function edgeScrollStep(y: number, top: number, bottom: number): number {
  const zone = Math.min(EDGE_SCROLL_ZONE, (bottom - top) / 2);
  if (zone <= 0) return 0;
  const step = (depth: number) =>
    Math.max(
      1,
      Math.round((Math.min(depth, zone) / zone) * EDGE_SCROLL_MAX_STEP),
    );
  if (y < top + zone) return -step(top + zone - y);
  if (y > bottom - zone) return step(y - (bottom - zone));
  return 0;
}

/** The nearest ancestor of `element` that scrolls vertically, or null. */
export function verticalScroller(element: Element | null): HTMLElement | null {
  for (let node = element?.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      node.scrollHeight > node.clientHeight
    )
      return node;
  }
  return null;
}
