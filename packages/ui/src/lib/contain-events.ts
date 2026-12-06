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
 * Escape goes on in the document: Base UI's layers close on it from a
 * document listener (lib/layer-stack decides which one), and the one that
 * closes stops it there.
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
