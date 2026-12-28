// @vitest-environment jsdom
import { act, useMemo, type PointerEvent, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

import {
  initialStudioState,
  type NewWidget,
  type StudioAction,
} from "@/lib/studio-document";
import { studioEn } from "@/messages/studio/en";

import {
  ID,
  byRole,
  click,
  inspector,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  testLoad,
  textWidget,
} from "../inspector/test-studio";
import { useAddWidgetDrag } from "../rail/use-add-widget-drag";
import { widgetTargetId } from "../shared/studio-targets";
import type { CanvasOutline } from "../shared/studio-types";
import { renderHook } from "../test-hook";
import {
  StudioProvider,
  type StageHandleSlot,
  type StudioContextValue,
} from "./studio-context";
import {
  useRegisterStageHandle,
  useStageHandle,
  type StageHandle,
} from "./use-stage-handle";

// The stage's handle (spec "A stage handle"): the inspector, the stage's
// Escape and the palette reach the canvas through it, not by a query of
// the page.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const t = studioEn.studio.inspector;
const canvasLabel = studioEn.studio.canvas.label;

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  stubStudioBrowser();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

/** Mounts the Studio on one slide with two texts and selects the first. */
async function selectFirst() {
  const widgets: DashboardWidget[] = [textWidget(11), textWidget(12, { y: 4 })];
  ({ unmount } = await mountStudio(
    testDashboard([{ id: ID(2), widgets }]),
    testLoad(),
  ));
  await click(document.getElementById(widgetTargetId(ID(11)))!);
}

const key = (target: Element, name: string) =>
  act(async () => {
    target.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: name,
        bubbles: true,
        cancelable: true,
      }),
    );
  });

describe("the stage handle in the Studio", () => {
  it("focus after Delete from the inspector's menu lands on the canvas", async () => {
    await selectFirst();
    await click(byRole("button", t.widgetMenu, inspector()));
    await settle(50);
    await click(byRole("menuitem", t.deleteWidget));
    await settle(100);
    expect(document.getElementById(widgetTargetId(ID(11)))).toBeNull();
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      canvasLabel,
    );
  });

  it("focus after Delete from the canvas lands on the canvas", async () => {
    await selectFirst();
    const button = document.getElementById(widgetTargetId(ID(11)))!;
    button.focus();
    await key(button, "Delete");
    await settle(20);
    expect(document.getElementById(widgetTargetId(ID(11)))).toBeNull();
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      canvasLabel,
    );
  });

  it("Escape on the stage", async () => {
    await selectFirst();
    // A control of the stage that is not the canvas: the format tab.
    const stage = document.querySelector('[data-testid="studio-stage"]')!;
    const tab = stage.querySelector<HTMLElement>('[role="tab"]')!;
    tab.focus();
    expect(
      document.getElementById(widgetTargetId(ID(11)))?.dataset.selected,
    ).toBeDefined();
    expect(document.activeElement).toBe(tab);
    await key(tab, "Escape");
    await settle();
    // The slide is edited again (the inspector's slide tabs), and the
    // focus is on the canvas.
    expect(
      document.getElementById(widgetTargetId(ID(11)))?.dataset.selected,
    ).toBeUndefined();
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      canvasLabel,
    );
  });
});

describe("useStageHandle", () => {
  const text: DashboardWidget = textWidget(21, { w: 6, h: 4 });
  const state = initialStudioState(
    testDashboard([{ id: ID(2), widgets: [text] }]),
    "en",
  );
  const pointer = (clientX: number, clientY: number) =>
    ({
      button: 0,
      pointerId: 7,
      clientX,
      clientY,
      currentTarget: { setPointerCapture: () => undefined },
    }) as unknown as PointerEvent<HTMLButtonElement>;
  const newText = {
    type: "text",
    title: null,
    text: "",
    options: { size: "body", align: "start" },
  } as NewWidget;

  /** A stage that registers a canvas 1,200 × 675 px at the page's corner. */
  function Stage({ children }: { children: ReactNode }) {
    const handle = useMemo(
      (): StageHandle => ({
        focusCanvas: () => undefined,
        canvasRect: () =>
          ({
            left: 0,
            top: 0,
            right: 1200,
            bottom: 675,
            width: 1200,
            height: 675,
          }) as DOMRect,
      }),
      [],
    );
    useRegisterStageHandle(handle);
    return children;
  }

  function within(stage: boolean) {
    const slot: StageHandleSlot = { current: null };
    return (node: ReactNode) => (
      <StudioProvider value={{ stage: slot } as unknown as StudioContextValue}>
        {stage ? <Stage>{node}</Stage> : node}
      </StudioProvider>
    );
  }

  async function dragTo(wrap: (node: ReactNode) => ReactNode) {
    const outlines: Array<CanvasOutline | null> = [];
    const actions: StudioAction[] = [];
    const view = await renderHook(
      useAddWidgetDrag,
      {
        document: state.draft,
        slide: state.draft.slides[0]!,
        metrics: [],
        imageIds: [],
        dispatch: (action) => actions.push(action),
        onDragNew: (outline) => outlines.push(outline),
      },
      { wrap },
    );
    await view.run(() =>
      view.current().onPointerDown(pointer(5, 700), "text", newText),
    );
    await view.run(() => view.current().onPointerMove(pointer(1100, 600)));
    await view.run(() => view.current().onPointerEnd(pointer(1100, 600), true));
    await view.flush();
    await view.unmount();
    return { outlines, actions };
  }

  it("the palette drop reads canvasRect()", async () => {
    // No canvas element in the page: the box is the handle's.
    expect(document.querySelector("[data-editor-overlay]")).toBeNull();
    const { outlines, actions } = await dragTo(within(true));
    const shown = outlines.find((outline) => outline !== null)!;
    expect(shown.blocked).toBe(false);
    expect(actions).toEqual([
      {
        type: "addWidgetAt",
        // Its own id, so its scope's name can follow into its step.
        id: expect.any(String),
        widget: newText,
        placement: shown.placement,
      },
    ]);
  });

  it("is inert until the stage registers: no box, no drop, no focus", async () => {
    const { outlines, actions } = await dragTo(within(false));
    expect(outlines.every((outline) => outline === null)).toBe(true);
    expect(actions).toEqual([]);
    const view = await renderHook(() => useStageHandle(), undefined);
    expect(view.current().canvasRect()).toBeNull();
    expect(() => view.current().focusCanvas()).not.toThrow();
    await view.unmount();
  });
});
