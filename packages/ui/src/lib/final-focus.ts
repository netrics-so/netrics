import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";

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
 *
 * afterFocusReturn tells the app when the layers open now have closed
 * and given the focus back, so a page can move it on from there (after a
 * delete, to the next row) instead of guessing how long a layer takes.
 */

let pending: HTMLElement | null = null;

/**
 * The Modals, Flyouts and Drawers that hold the focus: open, or closing
 * and not yet given it back. One token per layer.
 */
const holding = new Set<symbol>();
/** Callers of afterFocusReturn, each with the layers it still waits for. */
const waiting = new Set<{ layers: Set<symbol>; then: () => void }>();

function released(layer: symbol): void {
  if (!holding.delete(layer)) return;
  for (const waiter of [...waiting]) {
    waiter.layers.delete(layer);
    if (waiter.layers.size > 0) continue;
    waiting.delete(waiter);
    waiter.then();
  }
}

/**
 * Calls `then` once every Modal, Flyout and Drawer open or closing now
 * has closed and given the focus back (Base UI moves it as the popup
 * leaves the document; this runs after that). At once when none is open
 * or closing. Layers that open later are not waited for. A layer that
 * never closes never calls back. Returns a function that cancels the
 * wait.
 */
export function afterFocusReturn(then: () => void): () => void {
  if (holding.size === 0) {
    then();
    return () => {};
  }
  const waiter = { layers: new Set(holding), then };
  waiting.add(waiter);
  return () => {
    waiting.delete(waiter);
  };
}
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
  const wasOpen = useRef(false);
  const [layer] = useState(() => Symbol("layer"));
  // Held from the opening until Base UI has returned the focus: it asks
  // for the target (the function below) as the closed popup leaves the
  // document and moves the focus in a microtask, so a timer set then
  // runs after it. It also asks while the popup stays (a re-run of its
  // effect): the layer is still holding then.
  const release = useCallback(() => {
    setTimeout(() => {
      if (!popup.current?.isConnected) released(layer);
    }, 0);
  }, [popup, layer]);
  useLayoutEffect(() => {
    if (open) holding.add(layer);
  }, [open, layer]);
  // Gone while open or closing: nothing is left to give the focus back.
  useEffect(() => release, [release]);
  // Before paint and before any timer: the menu item's handover is
  // still there when the layer it opened commits. A fresh opening with
  // nothing handed over forgets the last opener; a second run of the same
  // opening (React's strict mode) keeps it.
  useLayoutEffect(() => {
    if (!open) {
      wasOpen.current = false;
      return;
    }
    if (pending) {
      opener.current = pending;
      pending = null;
    } else if (!wasOpen.current) {
      opener.current = null;
    }
    wasOpen.current = true;
  }, [open]);
  return () => {
    release();
    if (movedOut(popup)) return false;
    // The first target still in the document; else Base UI's default.
    const target = [returnFocusTo?.current, opener.current].find(
      (element) => element?.isConnected,
    );
    return target ?? true;
  };
}
