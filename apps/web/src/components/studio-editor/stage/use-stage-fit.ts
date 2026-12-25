"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/*
 * The canvas box's size (web UI redesign, stage 5, Task 11; spec "The
 * picture"): the largest box of the format's aspect ratio that fits the
 * stage's body, never wider than the format's reference size (1,920 px
 * for 16:9). It is set on the canvas box, a wrapper outside
 * `.editor-canvas`; the canvas inside keeps its own inline sizing.
 */

type Size = { width: number; height: number };

/**
 * The largest box of `ratio` inside `available`, never above the
 * reference width. A box of nothing for an empty or invalid space.
 */
export function stageFit(
  available: Size,
  ratio: Size,
  reference: { width: number },
): Size {
  const aspect = ratio.width / ratio.height;
  if (!(aspect > 0) || !Number.isFinite(aspect)) return { width: 0, height: 0 };
  const width = Math.max(
    0,
    Math.min(available.width, available.height * aspect, reference.width),
  );
  return { width, height: width / aspect };
}

/**
 * `stageFit` on the content box of `body`, less the heights of the
 * elements `around` it (the lines above and below the canvas, which sit
 * inside the body with the box), followed live (one ResizeObserver on all
 * of them, no transition); null until the body is measured (the server's
 * paint, and where ResizeObserver does not exist).
 */
export function useStageFit(
  body: RefObject<HTMLElement | null>,
  ratio: Size,
  reference: { width: number },
  around: ReadonlyArray<RefObject<HTMLElement | null>> = [],
): Size | null {
  const [available, setAvailable] = useState<Size | null>(null);
  const watched = useRef<{
    element: HTMLElement;
    observer: ResizeObserver;
  } | null>(null);
  // After every render: the body may come and go with the view shown.
  useLayoutEffect(() => {
    const element = body.current;
    if (watched.current?.element === element) return;
    watched.current?.observer.disconnect();
    watched.current = null;
    if (!element || typeof ResizeObserver === "undefined") {
      setAvailable(null);
      return;
    }
    let room: Size | null = null;
    const taken = new Map<Element, number>();
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === element) {
          room = {
            width: entry.contentRect.width,
            height: entry.contentRect.height,
          };
        } else {
          taken.set(
            entry.target,
            entry.borderBoxSize?.[0]?.blockSize ??
              entry.target.getBoundingClientRect().height,
          );
        }
      }
      if (!room) return;
      let height = room.height;
      for (const value of taken.values()) height -= value;
      const next = { width: room.width, height: Math.max(0, height) };
      setAvailable((last) =>
        last && last.width === next.width && last.height === next.height
          ? last
          : next,
      );
    });
    observer.observe(element);
    for (const ref of around) if (ref.current) observer.observe(ref.current);
    watched.current = { element, observer };
  });
  useLayoutEffect(
    () => () => {
      watched.current?.observer.disconnect();
      watched.current = null;
    },
    [],
  );
  if (!available) return null;
  return stageFit(available, ratio, reference);
}
