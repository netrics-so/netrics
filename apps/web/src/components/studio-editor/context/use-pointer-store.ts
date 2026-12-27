"use client";

import { useCallback, useMemo, useRef, useSyncExternalStore } from "react";

import type { CanvasOutline } from "../shared/studio-types";

/**
 * A new widget dragged from the add palette over the canvas (#241): where
 * it would land, whether the spot is taken, and what that is called.
 */
export type IncomingDrop = CanvasOutline;

/*
 * Pointer-rate state outside React context: the palette drag sets the
 * drop outline on every pointer move, and only what reads it (the
 * canvas's outline, the palette) renders again; the regions that read the
 * Studio's context do not. One Studio is open at a time, so the store is
 * the module's; the Studio clears it when it goes and when review mode
 * replaces the editor (a drag cut off before its pointer was let go
 * leaves no outline for the next Studio or the editor shown again).
 */

let incoming: IncomingDrop | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Two outlines that draw the same: the same cells, state and label. */
function sameDrop(a: IncomingDrop | null, b: IncomingDrop | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const p = a.placement;
  const q = b.placement;
  return (
    a.blocked === b.blocked &&
    a.label === b.label &&
    p.x === q.x &&
    p.y === q.y &&
    p.w === q.w &&
    p.h === q.h
  );
}

/**
 * Sets the drop outline (null: no drag over the canvas). A move that lands
 * on the same cells notifies nobody.
 */
export function setIncoming(next: IncomingDrop | null): void {
  if (sameDrop(incoming, next)) return;
  incoming = next;
  for (const listener of [...listeners]) listener();
}

/**
 * What `select` picks from the drop outline; the component renders again
 * only when that value changes (`Object.is`).
 */
export function useIncoming<T>(
  select: (incoming: IncomingDrop | null) => T,
): T {
  // The last outline read and what was picked from it: the snapshot stays
  // the same object while the picked value does not change.
  const last = useRef<{
    from: IncomingDrop | null;
    by: (incoming: IncomingDrop | null) => T;
    value: T;
  } | null>(null);
  const snapshot = useCallback((): T => {
    const seen = last.current;
    if (seen && seen.from === incoming && seen.by === select) return seen.value;
    const value = select(incoming);
    const kept = seen && Object.is(seen.value, value) ? seen.value : value;
    last.current = { from: incoming, by: select, value: kept };
    return kept;
  }, [select]);
  // On the server no drag runs: the selection of no outline, kept.
  const server = useMemo(() => select(null), [select]);
  const serverSnapshot = useCallback(() => server, [server]);
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}
