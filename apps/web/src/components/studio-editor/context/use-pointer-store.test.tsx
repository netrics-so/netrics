// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  setIncoming,
  useIncoming,
  type IncomingDrop,
} from "./use-pointer-store";

// The palette drag's drop outline in its own store (spec "Pointer-rate
// state in its own store"): a drag re-renders the outline and the
// palette, not the inspector.

const drop = (x: number, blocked = false): IncomingDrop => ({
  placement: { x, y: 0, w: 4, h: 2 },
  blocked,
  label: `Column ${x + 1}`,
});

const renders = { inspector: 0, outline: 0 };
const seen: { outline: IncomingDrop | null; dragging: boolean } = {
  outline: null,
  dragging: false,
};

const isDragging = (incoming: IncomingDrop | null) => incoming !== null;
const theOutline = (incoming: IncomingDrop | null) => incoming;

/** Reads only whether a drag is on (as a region that dims would). */
function InspectorLike() {
  renders.inspector += 1;
  seen.dragging = useIncoming(isDragging);
  return null;
}

/** Reads the outline itself (the canvas's drop outline). */
function OutlineLike() {
  renders.outline += 1;
  seen.outline = useIncoming(theOutline);
  return null;
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;

beforeEach(async () => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  setIncoming(null);
  renders.inspector = 0;
  renders.outline = 0;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <>
        <InspectorLike />
        <OutlineLike />
      </>,
    ),
  );
});

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  setIncoming(null);
});

const move = (next: IncomingDrop | null) =>
  act(async () => {
    setIncoming(next);
  });

describe("the pointer store", () => {
  it("a drag's pointer moves re-render only subscribers whose selected value changed", async () => {
    expect(renders).toEqual({ inspector: 1, outline: 1 });
    expect(seen).toEqual({ outline: null, dragging: false });

    // The drag reaches the canvas: both selected values change.
    await move(drop(0));
    expect(renders).toEqual({ inspector: 2, outline: 2 });
    expect(seen).toEqual({ outline: drop(0), dragging: true });

    // Moves over the canvas: the outline follows, the inspector does not.
    await move(drop(1));
    await move(drop(2, true));
    await move(drop(3));
    expect(renders).toEqual({ inspector: 2, outline: 5 });
    expect(seen.outline).toEqual(drop(3));

    // A move within the same cell: a new object, the same outline.
    await move(drop(3));
    expect(renders).toEqual({ inspector: 2, outline: 5 });

    // The drag leaves: both change again.
    await move(null);
    expect(renders).toEqual({ inspector: 3, outline: 6 });
    expect(seen).toEqual({ outline: null, dragging: false });
  });
});
