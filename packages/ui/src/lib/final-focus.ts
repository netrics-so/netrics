import type { RefObject } from "react";

/**
 * Where focus goes when a layer closes: back to where it was before it
 * opened (Base UI's default), unless the app has already put it somewhere
 * else outside the layer by then (after a confirmed action, the next
 * heading, say): that choice stands.
 */
export function finalFocus(popup: RefObject<HTMLElement | null>) {
  return (): boolean => {
    const active = document.activeElement;
    return (
      !active ||
      active === document.body ||
      !popup.current ||
      popup.current.contains(active)
    );
  };
}
