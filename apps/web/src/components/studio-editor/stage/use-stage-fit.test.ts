// @vitest-environment jsdom
import { act, createElement, useRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { stageFit, useStageFit } from "./use-stage-fit";

// The canvas box's fit (web UI redesign, stage 5, Task 11; spec "The
// picture").

const WIDE = { width: 16, height: 9 };
const TALL = { width: 9, height: 16 };

describe("stageFit", () => {
  it("1,244 × 700 for 16:9 gives 1,244 × 699.75", () => {
    expect(
      stageFit({ width: 1244, height: 700 }, WIDE, { width: 1920 }),
    ).toEqual({ width: 1244, height: 699.75 });
  });

  it("the reference width caps the box", () => {
    expect(
      stageFit({ width: 2600, height: 1400 }, WIDE, { width: 1920 }),
    ).toEqual({ width: 1920, height: 1080 });
  });

  it("a 9:16 box in a wide stage is height-bound", () => {
    expect(
      stageFit({ width: 1244, height: 640 }, TALL, { width: 1080 }),
    ).toEqual({ width: 360, height: 640 });
  });

  it("an empty stage gives an empty box", () => {
    expect(stageFit({ width: 0, height: 0 }, WIDE, { width: 1920 })).toEqual({
      width: 0,
      height: 0,
    });
  });
});

describe("useStageFit", () => {
  type Entry = {
    target: Element;
    contentRect: { width: number; height: number };
    borderBoxSize?: Array<{ blockSize: number }>;
  };
  let report: ((entries: Entry[]) => void) | null = null;
  const observedTargets: Element[] = [];
  afterEach(() => {
    report = null;
    observedTargets.length = 0;
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  function stubObserver() {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: (entries: Entry[]) => void) {
          report = callback;
        }
        observe(target: Element) {
          observedTargets.push(target);
        }
        disconnect() {
          report = null;
        }
      },
    );
  }

  it("follows the body's size live, null until it is measured; the lines around the box take their room", async () => {
    stubObserver();
    const seen: Array<{ width: number; height: number } | null> = [];
    let elements: { body: Element; above: Element; below: Element } | null =
      null;
    function Probe() {
      const body = useRef<HTMLDivElement>(null);
      const above = useRef<HTMLDivElement>(null);
      const below = useRef<HTMLDivElement>(null);
      seen.push(useStageFit(body, WIDE, { width: 1920 }, [above, below]));
      return createElement(
        "div",
        { ref: body },
        createElement("div", { ref: above }),
        createElement("div", { ref: below }),
      );
    }
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(createElement(Probe)));
    expect(seen.at(-1)).toBeNull();
    const [body, above, below] = observedTargets as [Element, Element, Element];
    elements = { body, above, below };
    expect(observedTargets).toHaveLength(3);
    await act(async () =>
      report?.([
        { target: elements!.body, contentRect: { width: 1244, height: 700 } },
      ]),
    );
    expect(seen.at(-1)).toEqual({ width: 1244, height: 699.75 });
    // The line above (24 px) and the status line (40 px) are not canvas.
    await act(async () =>
      report?.([
        {
          target: elements!.above,
          contentRect: { width: 0, height: 0 },
          borderBoxSize: [{ blockSize: 24 }],
        },
        {
          target: elements!.below,
          contentRect: { width: 0, height: 0 },
          borderBoxSize: [{ blockSize: 40 }],
        },
      ]),
    );
    expect(seen.at(-1)!.height).toBeCloseTo(700 - 24 - 40);
    expect(seen.at(-1)!.width).toBeCloseTo(((700 - 24 - 40) * 16) / 9);
    await act(async () =>
      report?.([
        { target: elements!.body, contentRect: { width: 800, height: 900 } },
      ]),
    );
    expect(seen.at(-1)).toEqual({ width: 800, height: 450 });
    await act(async () => root.unmount());
  });
});
