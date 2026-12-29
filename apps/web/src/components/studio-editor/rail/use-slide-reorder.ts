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
import { edgeScrollStep, verticalScroller } from "@/lib/studio-edge-scroll";

interface DragState {
  slideId: string;
  from: number;
  /** The gap the slide would be dropped in (0 … n). */
  insertAt: number;
}

/**
 * The rail's order (ADR 0015 section 9): Alt+Arrow keys move the focused
 * slide, the drag handle moves it with a pointer to the gap it is dropped
 * in (`insertionIndex`, `reorderTarget`); the moved slide keeps focus.
 * The rows are measured where they are now, at each move and each scroll
 * of the rail during the drag, and near the rail's top or bottom edge the
 * rail scrolls (`edgeScrollStep`), so a slide reaches rows out of sight.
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

  // The drag as the pointer, the scroll and the frames read it (the state
  // draws it), the pointer's last height, the rail that scrolls, the
  // frame of the edge scroll, and the end of the scroll listener.
  const dragging = useRef<DragState | null>(null);
  const pointerY = useRef(0);
  const scroller = useRef<HTMLElement | null>(null);
  const frame = useRef<number | null>(null);
  const unlisten = useRef<(() => void) | null>(null);

  function show(next: DragState | null) {
    dragging.current = next;
    setDrag(next);
  }

  /** The gap under the pointer, by the rows as they are now. */
  function place() {
    const current = dragging.current;
    if (!current) return;
    const insertAt = insertionIndex(midpoints(), pointerY.current);
    if (insertAt !== current.insertAt) show({ ...current, insertAt });
  }

  /** One frame of the edge scroll; the next while it still moves. */
  function edgeScroll() {
    frame.current = null;
    const list = scroller.current;
    if (!dragging.current || !list) return;
    const box = list.getBoundingClientRect();
    const step = edgeScrollStep(pointerY.current, box.top, box.bottom);
    if (step === 0) return;
    const before = list.scrollTop;
    list.scrollTop = before + step;
    if (list.scrollTop === before) return;
    place();
    frame.current = requestAnimationFrame(edgeScroll);
  }

  function stopDrag() {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    unlisten.current?.();
    unlisten.current = null;
    scroller.current = null;
    show(null);
  }

  // Gone mid-drag (the rail unmounted): no frame or listener left behind.
  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      unlisten.current?.();
    },
    [],
  );

  function onHandleDown(event: PointerEvent<HTMLSpanElement>, index: number) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const slideId = slides[index]!.id;
    pointerY.current = event.clientY;
    // The rail's scroll moves the rows under a still pointer: the gap
    // follows (a wheel, a touchpad, the edge scroll).
    const list = verticalScroller(items.current.get(slideId) ?? null);
    scroller.current = list;
    if (list) {
      list.addEventListener("scroll", place, { passive: true });
      unlisten.current = () => list.removeEventListener("scroll", place);
    }
    show({ slideId, from: index, insertAt: index });
  }

  function onHandleMove(event: PointerEvent<HTMLSpanElement>) {
    if (!dragging.current) return;
    pointerY.current = event.clientY;
    place();
    if (frame.current === null && scroller.current)
      frame.current = requestAnimationFrame(edgeScroll);
  }

  function onHandleUp() {
    const current = dragging.current;
    if (!current) return;
    const to = reorderTarget(current.from, current.insertAt);
    stopDrag();
    if (to !== current.from) {
      move(current.slideId, to);
    }
  }

  return {
    items,
    buttons,
    drag,
    cancelDrag: stopDrag,
    onItemKeyDown,
    onHandleDown,
    onHandleMove,
    onHandleUp,
  };
}
