"use client";

import { useLayoutEffect, useMemo } from "react";

import { useStageSlot } from "./studio-context";

/**
 * What the stage offers the other regions (spec "A stage handle"): the
 * canvas to give the focus to (after a widget's deletion, Escape) and its
 * box on the page (the palette's drop).
 */
export type StageHandle = {
  /** Focuses the canvas group shown (primary or custom format), if any. */
  focusCanvas(): void;
  /** The canvas group's box on the page; null while none is shown. */
  canvasRect(): DOMRect | null;
};

/**
 * The stage's handle. Before the stage registers (and outside the
 * Studio) it does nothing and has no box; the object stays the same, and
 * each call asks the handle registered at that moment.
 */
export function useStageHandle(): StageHandle {
  const slot = useStageSlot();
  return useMemo(
    () => ({
      focusCanvas: () => slot?.current?.focusCanvas(),
      canvasRect: () => slot?.current?.canvasRect() ?? null,
    }),
    [slot],
  );
}

/** Registers the stage's handle while the stage is mounted (stage.tsx). */
export function useRegisterStageHandle(handle: StageHandle): void {
  const slot = useStageSlot();
  useLayoutEffect(() => {
    if (!slot) return;
    slot.current = handle;
    return () => {
      if (slot.current === handle) slot.current = null;
    };
  }, [slot, handle]);
}
