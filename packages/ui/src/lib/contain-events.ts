import type { SyntheticEvent } from "react";

/*
 * Keeps a layer's keyboard and clipboard events away from the page behind
 * it. A modal layer makes the page inert for the pointer and the focus,
 * but the events of its own fields still bubble: through the React tree
 * to the page's components, and in the document to window, where page
 * shortcuts listen (the Studio's Ctrl/Cmd+S, undo and widget paste). Only
 * the propagation stops: nothing is prevented, so typing, IME
 * composition, copy and paste in the layer's fields and the browser's own
 * shortcuts work as always. The layer's own handlers have run by then.
 *
 * Escape stops at the layer's portal container like every other key:
 * the synthetic stopPropagation (contain's first line) stops the native
 * event where React hears it (the portal's container, the body), so no
 * bubbling listener on the document or the window hears it (a capture
 * listener does, before the event reaches the layer). The layer closes
 * on it all the same: Base UI handles Escape on its popup's own element
 * (and stops it there too when it closes), and lib/layer-stack decides
 * which layer closes. The branch below only skips a second, redundant
 * stop for Escape.
 */
function contain(event: SyntheticEvent) {
  event.stopPropagation();
  if ((event.nativeEvent as KeyboardEvent).key === "Escape") return;
  event.nativeEvent.stopPropagation();
}

/** Spread on a layer's popup element. */
export const containEvents = {
  onKeyDown: contain,
  onKeyUp: contain,
  onCopy: contain,
  onCut: contain,
  onPaste: contain,
} as const;
