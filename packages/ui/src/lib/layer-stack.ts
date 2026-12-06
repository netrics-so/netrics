"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

/*
 * The open layers, in the order they opened (spec "Layers": Escape closes
 * the topmost layer). Base UI closes a popup on Escape or an outside press
 * from a listener on the document, one per open popup. Popups nested in
 * one React tree of menus and popovers know about each other; a Select or
 * a tooltip inside a flyout, or a confirmation rendered beside one, do
 * not, so one Escape would close them all. Every layer and popup of
 * @netrics/ui (Flyout, Modal, DropdownMenu, Popover, Select, Tooltip)
 * registers here while it is open and asks before it lets itself be
 * dismissed:
 *
 * - a layer that is not the top one ignores Escape, outside presses and
 *   focus leaving it;
 * - one key or press dismisses one layer: the first layer that accepts it
 *   marks the event, and every other layer ignores that same event, so it
 *   does not matter in which order the listeners hear it.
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
      if (!isTop(id) || (event && handled.has(event))) {
        details.cancel();
        return true;
      }
      if (event) handled.add(event);
      return false;
    },
  };
}

/** The one stack of the page. */
export const layers = createLayerStack();

/**
 * Registers a layer while `open` is true. Returns a check for its
 * onOpenChange: true when a dismissal must be ignored (it is cancelled
 * already).
 */
export function useLayer(open: boolean): (details: DismissDetails) => boolean {
  const id = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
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
