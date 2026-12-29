"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

/*
 * The open layers, in the order they opened (spec "Layers": Escape closes
 * the topmost layer). Base UI closes a popup on Escape or an outside press
 * from a listener on the document, one per open popup. Popups nested in
 * one React tree of menus and popovers know about each other; dialogs
 * side by side (a confirmation rendered beside a flyout) do not, so one
 * Escape would close them all. Flyout, Modal, DropdownMenu, Popover and
 * Select register here while they are open and ask before they let
 * themselves be dismissed:
 *
 * - a layer that is not the top one ignores Escape, outside presses and
 *   focus leaving it;
 * - one key dismisses one layer: the first layer that accepts it marks
 *   the event, and every other layer ignores that same event, so it does
 *   not matter in which order the listeners hear it;
 * - one pointer press dismisses one layer: a Select closes on the press's
 *   pointerdown, a flyout on its click; once a layer has accepted an
 *   outside press, the rest of that press (until the next pointerdown, or
 *   a click without a pointer) is ignored by the others. A flyout with
 *   unsaved changes therefore does not ask to discard when a press on its
 *   backdrop only closed a popup.
 *
 * A layer opened inside another one registers after it, also when both
 * open in one render (defaultOpen): Base UI renders a popup's content
 * only once its portal exists, a commit later than the layer around it.
 *
 * Tooltips do not register: one closes on any press, and must not swallow
 * the press that closes a flyout. Base UI closes an open tooltip alone on
 * Escape (shell-layers e2e).
 *
 * Explicit closes (a close button, a menu item, the app setting open to
 * false) are never stopped.
 */

/** The part of Base UI's change details the stack reads. */
export interface DismissDetails {
  reason: string;
  event?: Event;
  cancel(): void;
}

/** Ways of closing that only the topmost layer may act on. */
const DISMISSALS = new Set(["escape-key", "outside-press", "focus-out"]);

export function createLayerStack() {
  const open: number[] = [];
  const handled = new WeakSet<Event>();
  let next = 0;
  // The current pointer press already dismissed a layer.
  let pressHandled = false;
  const isTop = (id: number) => open.at(-1) === id;
  return {
    /** Registers a layer that just opened, on top; its id. */
    open(): number {
      next += 1;
      open.push(next);
      return next;
    },
    /** Removes a layer, wherever it is in the stack. */
    close(id: number) {
      const index = open.indexOf(id);
      if (index >= 0) open.splice(index, 1);
    },
    isTop,
    /** A new press begins (before any layer hears it: listenForPresses). */
    startPress() {
      pressHandled = false;
    },
    get size() {
      return open.length;
    },
    /**
     * Whether layer `id` must stay open on this request to close it. When
     * it must, the request is cancelled (Base UI then keeps it open).
     */
    ignores(id: number, details: DismissDetails): boolean {
      if (!DISMISSALS.has(details.reason)) return false;
      const event = details.event;
      const press = details.reason === "outside-press";
      if (
        !isTop(id) ||
        (event && handled.has(event)) ||
        (press && pressHandled)
      ) {
        details.cancel();
        return true;
      }
      if (event) handled.add(event);
      if (press) pressHandled = true;
      return false;
    },
  };
}

/** The one stack of the page. */
export const layers = createLayerStack();

/**
 * Whether any layer (a Flyout, Modal, DropdownMenu, Popover or Select) is
 * open: a page's own document shortcuts rest while one is, so no key acts
 * on what lies behind it (the Studio's, #848).
 */
export function isAnyLayerOpen(): boolean {
  return layers.size > 0;
}

let listening = false;
/**
 * Marks the start of every press on the window in the capture phase, so
 * before any dismissal listener of Base UI hears it (those listen on the
 * document), whichever was added first. A pointer press starts on its
 * pointerdown; a click without a pointer (a key on a button, a script's
 * click(): `detail` 0) is a press of its own, so it is never taken for
 * the rest of a press that already closed a layer.
 */
function listenForPresses() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("pointerdown", () => layers.startPress(), true);
  window.addEventListener(
    "click",
    (event) => {
      if (event.detail === 0) layers.startPress();
    },
    true,
  );
}

/**
 * Registers a layer while `open` is true. Returns a check for its
 * onOpenChange: true when a dismissal must be ignored (it is cancelled
 * already).
 */
export function useLayer(open: boolean): (details: DismissDetails) => boolean {
  const id = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    listenForPresses();
    const own = layers.open();
    id.current = own;
    return () => {
      layers.close(own);
      if (id.current === own) id.current = null;
    };
  }, [open]);
  return useCallback(
    (details: DismissDetails) =>
      id.current !== null && layers.ignores(id.current, details),
    [],
  );
}
