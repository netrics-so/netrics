import { useLayoutEffect, useRef, type RefObject } from "react";

/*
 * Where the focus goes when a layer (Modal, Flyout, Drawer) closes.
 *
 * Base UI returns it to the element that had it when the layer opened.
 * That is not enough: Safari and Firefox on macOS do not focus a button
 * on click (the body has the focus then), and a menu item that opens a
 * layer is gone with its menu. So, in this order:
 *
 * 1. If the app has already put the focus somewhere else outside the
 *    layer as it closes (after a confirmed action, the next heading,
 *    say), that choice stands.
 * 2. returnFocusTo, the caller's ref to the control that opened it.
 * 3. The trigger of the DropdownMenu whose item opened the layer: the
 *    item hands it over (rememberOpener) as it runs, and a layer that
 *    opens in the same task takes it.
 * 4. Base UI's default.
 *
 * A target no longer in the document (the row was deleted) is skipped.
 */

let pending: HTMLElement | null = null;
let expiry: ReturnType<typeof setTimeout> | undefined;

/**
 * Called by a menu item as it runs: a layer that opens before the next
 * task returns the focus to `element` when it closes. A layer opened
 * later (after a request, say) does not take it; pass returnFocusTo then.
 */
export function rememberOpener(element: HTMLElement | null): void {
  pending = element;
  clearTimeout(expiry);
  expiry = setTimeout(() => {
    pending = null;
  }, 0);
}

/** Whether the app has put the focus outside the popup, on purpose. */
function movedOut(popup: RefObject<HTMLElement | null>): boolean {
  const active = document.activeElement;
  return (
    !!active &&
    active !== document.body &&
    !!popup.current &&
    !popup.current.contains(active)
  );
}

/**
 * Steps 1 and 4 only, for a layer that is never opened from a menu
 * (the command palette): Base UI's default unless the app moved the
 * focus.
 */
export function finalFocus(popup: RefObject<HTMLElement | null>) {
  return (): boolean => !movedOut(popup);
}

/**
 * The finalFocus function of a layer's Base UI popup. `popup` is the
 * layer's popup element, `open` its open state.
 */
export function useFinalFocus(
  popup: RefObject<HTMLElement | null>,
  open: boolean,
  returnFocusTo?: RefObject<HTMLElement | null>,
): () => boolean | HTMLElement {
  const opener = useRef<HTMLElement | null>(null);
  // Before paint and before any timer: the menu item's handover is
  // still there when the layer it opened commits.
  useLayoutEffect(() => {
    if (!open) return;
    opener.current = pending;
    pending = null;
  }, [open]);
  return () => {
    if (movedOut(popup)) return false;
    const target = returnFocusTo?.current ?? opener.current;
    return target?.isConnected ? target : true;
  };
}
