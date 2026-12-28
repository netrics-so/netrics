"use client";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  insertionIndex,
  reorderTarget,
  type StudioAction,
  type StudioSlide,
} from "@/lib/studio-document";

interface DragState {
  slideId: string;
  from: number;
  /** The gap the slide would be dropped in (0 … n). */
  insertAt: number;
  midpoints: number[];
}

/**
 * The rail's order (ADR 0015 section 9): Alt+Arrow keys move the focused
 * slide, the drag handle moves it with a pointer to the gap it is dropped
 * in (`insertionIndex`, `reorderTarget`); the moved slide keeps focus.
 * Arrows, Home and End move the focus; Delete and Backspace select the
 * slide and hand it to `onRequestDelete` (the rail deletes it with a
 * notice that offers Undo, no question).
 */
export function useSlideReorder({
  slides,
  dispatch,
  onRequestDelete,
}: {
  slides: StudioSlide[];
  dispatch: (action: StudioAction) => void;
  /** Delete or Backspace on a slide (not the last one): delete it. */
  onRequestDelete?: (slideId: string) => void;
}) {
  const items = useRef(new Map<string, HTMLLIElement>());
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const [drag, setDrag] = useState<DragState | null>(null);
  /**
   * The slide moved, where it was asked to go, and the order it was
   * moved in: kept for one change only.
   */
  const focusAfterMove = useRef<{
    slideId: string;
    to: number;
    order: string;
  } | null>(null);

  // After a keyboard move the moved slide keeps focus in its new place.
  // The next change of the slides decides, and only the move itself
  // counts: the same slides in an order with that slide where it was
  // asked to go. A move the reducer refused (the rail's end, a save
  // running) changes nothing, and a later edit (a slide added before it,
  // which also shifts it) must not take the focus.
  useEffect(() => {
    const pending = focusAfterMove.current;
    if (!pending) return;
    focusAfterMove.current = null;
    const now = slides.findIndex((slide) => slide.id === pending.slideId);
    const sameSlides =
      slides
        .map((slide) => slide.id)
        .sort()
        .join(" ") === pending.order;
    if (now >= 0 && now === pending.to && sameSlides)
      buttons.current.get(pending.slideId)?.focus();
  }, [slides]);

  function move(slideId: string, to: number) {
    focusAfterMove.current = {
      slideId,
      to,
      order: slides
        .map((slide) => slide.id)
        .sort()
        .join(" "),
    };
    dispatch({ type: "moveSlide", slideId, to });
  }

  function onItemKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const slide = slides[index]!;
    const up = event.key === "ArrowUp";
    const down = event.key === "ArrowDown";
    if (event.altKey && (up || down)) {
      event.preventDefault();
      move(slide.id, index + (up ? -1 : 1));
      return;
    }
    if (up || down || event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const target =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? slides.length - 1
            : Math.min(Math.max(index + (up ? -1 : 1), 0), slides.length - 1);
      buttons.current.get(slides[target]!.id)?.focus();
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      if (slides.length > 1) {
        event.preventDefault();
        dispatch({ type: "selectSlide", slideId: slide.id });
        dispatch({ type: "selectWidget", widgetId: null });
        onRequestDelete?.(slide.id);
      }
    }
  }

  function midpoints(): number[] {
    return slides.map((slide) => {
      const rect = items.current.get(slide.id)?.getBoundingClientRect();
      return rect ? rect.top + rect.height / 2 : 0;
    });
  }

  function onHandleDown(event: PointerEvent<HTMLSpanElement>, index: number) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const points = midpoints();
    setDrag({
      slideId: slides[index]!.id,
      from: index,
      insertAt: index,
      midpoints: points,
    });
  }

  function onHandleMove(event: PointerEvent<HTMLSpanElement>) {
    if (!drag) return;
    const insertAt = insertionIndex(drag.midpoints, event.clientY);
    if (insertAt !== drag.insertAt) {
      setDrag({ ...drag, insertAt });
    }
  }

  function onHandleUp() {
    if (!drag) return;
    const to = reorderTarget(drag.from, drag.insertAt);
    setDrag(null);
    if (to !== drag.from) {
      move(drag.slideId, to);
    }
  }

  return {
    items,
    buttons,
    drag,
    setDrag,
    onItemKeyDown,
    onHandleDown,
    onHandleMove,
    onHandleUp,
  };
}
