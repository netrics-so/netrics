"use client";

import { afterFocusReturn } from "@netrics/ui/lib/final-focus";
import { useCallback, useEffect, useRef } from "react";

/*
 * Where the focus goes after an item left a list (deleted, revoked): the
 * focus was on its menu or in its flyout, which go with it. The page moves
 * it to the next item, else the one before, else the page's primary
 * action (the caller's `target` finds that element).
 *
 * The layers the action went through (the question, the flyout) give the
 * focus back as they close, each in its own time, and the list read again
 * arrives in its own time too. So the move waits for both:
 *
 * - the layers open or closing when it was asked for have closed and
 *   given the focus back (afterFocusReturn of @netrics/ui), and
 * - the items read again no longer hold the one that left.
 *
 * It is dropped, never forced, when
 * - the items read again still hold it (a reading from before the action),
 * - the reader has moved the focus since the layers gave it back (it is
 *   neither where they put it nor on the page's body, where it falls when
 *   the element they put it on leaves with the item), or
 * - the layers never close (nothing is moved while one holds the focus).
 *
 * A second removal replaces the first one's move.
 */

type Pending = {
  removed: string;
  next: string | null;
  /** Where the layers put the focus back; undefined until they did. */
  returnedTo: Element | null | undefined;
  /** The items read again no longer hold `removed`. */
  gone: boolean;
  cancel: () => void;
};

/**
 * `items` are the list's current items (a new array when it is read
 * again), `idOf` an item's id, and `target(next)` the element to focus:
 * the link of item `next`, or with null the page's primary action.
 * Returns `moveFocusAfter(removed, next)`, to call once the item has
 * left (the request succeeded), with `next` the item after it (else the
 * one before, else null).
 */
export function useFocusAfterRemoval<T>(
  items: readonly T[],
  idOf: (item: T) => string,
  target: (next: string | null) => HTMLElement | null,
): (removed: string, next: string | null) => void {
  const pending = useRef<Pending | null>(null);
  const latest = useRef({ idOf, target });
  latest.current = { idOf, target };

  const settle = useCallback((move: Pending) => {
    if (pending.current !== move) return;
    if (move.returnedTo === undefined || !move.gone) return;
    pending.current = null;
    const active = document.activeElement;
    const untouched =
      !active || active === document.body || active === move.returnedTo;
    if (untouched) latest.current.target(move.next)?.focus();
  }, []);

  const drop = useCallback(() => {
    pending.current?.cancel();
    pending.current = null;
  }, []);

  const moveFocusAfter = useCallback(
    (removed: string, next: string | null) => {
      drop();
      const move: Pending = {
        removed,
        next,
        returnedTo: undefined,
        gone: false,
        cancel: () => {},
      };
      pending.current = move;
      move.cancel = afterFocusReturn(() => {
        move.returnedTo = document.activeElement;
        settle(move);
      });
    },
    [drop, settle],
  );

  // The items read again: the removed one is gone, or the move is off.
  useEffect(() => {
    const move = pending.current;
    if (!move) return;
    if (items.some((item) => latest.current.idOf(item) === move.removed)) {
      drop();
      return;
    }
    move.gone = true;
    settle(move);
  }, [items, drop, settle]);

  // Gone with the page: nothing is left to move.
  useEffect(() => drop, [drop]);

  return moveFocusAfter;
}
