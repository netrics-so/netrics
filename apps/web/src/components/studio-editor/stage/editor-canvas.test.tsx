// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import type { DashboardSettings, DashboardWidget } from "@netrics/contracts";
import { BUILTIN_THEMES, type ScreenFormat } from "@netrics/domain";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import type { StudioAction, StudioSlide } from "@/lib/studio-document";
import type { StudioEnv } from "@/lib/studio-widgets";

import { EditorCanvas } from "./editor-canvas";

// The canvas picture under the editing overlay (#1461): the dashboard
// surface draws there for the eye only. A chart's or a table's scroll
// area inside it is keyboard-focusable in Chromium and took tab stops
// before the overlay's widgets; the picture's chrome wrapper is inert, so
// nothing inside it takes a tab stop or a pointer event. The surface
// itself (`.editor-canvas`, its classes, inline style, tv.css) is
// unchanged: the wall's pictures stay the same.

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const widgets: DashboardWidget[] = [
  {
    type: "text",
    id: ID(21),
    x: 0,
    y: 0,
    w: 4,
    h: 2,
    title: "Notes",
    text: "Hello",
    options: { size: "body", align: "start" },
  },
];

const slide = (list: DashboardWidget[]): StudioSlide => ({
  id: ID(2),
  name: null,
  durationSeconds: null,
  enabled: true,
  background: null,
  logoImageId: null,
  scope: {},
  widgets: list,
});

const settings: DashboardSettings = {
  showHeader: true,
  autoAdvance: true,
  defaultSlideSeconds: 20,
  transition: "fade",
  themeBuiltin: "netrics_dark",
  themeId: null,
  accentColor: null,
  logoImageId: null,
};

const env: StudioEnv = {
  workspaceId: ID(3),
  timeZone: "UTC",
  fontScale: 1,
  showHeader: true,
  metrics: new Map(),
  connections: {},
  images: new Map(),
};

type Props = Parameters<typeof EditorCanvas>[0];

function canvas(extra: Partial<Props> = {}) {
  return (
    <EditorCanvas
      slide={slide(widgets)}
      dashboardName="Overview"
      settings={settings}
      tokens={BUILTIN_THEMES.netrics_dark.tokens}
      env={env}
      selectedWidgetId={null}
      widgetsWithProblems={new Set()}
      dispatch={() => undefined}
      {...extra}
    />
  );
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

// The surface's opening tag as stage 5 pinned it (editor-overlay.test.tsx):
// its class, the theme's variables and, for a format other than 16:9, the
// sizing.
const STYLE =
  "--t-background:#07090c;--t-surface:#11141a;--t-border:#23272e;--t-text:#e6e9ed;--t-label:#c5cad3;--t-muted:#8a919c;--t-accent:#7aa2f7;--t-up:#9fd6a8;--t-down:#f0a3a3;--t-warning:#e3b341;--t-chart-line:#7aa2f7;--t-chart-fill:#7aa2f7;--t-font-scale:1";
const SURFACE: Record<"16x9" | "21x9", string> = {
  "16x9": `<div class="editor-canvas" data-format="16x9" style="${STYLE}">`,
  "21x9": `<div class="editor-canvas" data-format="21x9" style="${STYLE};width:100%;max-width:calc(70vh * 2520 / 1080);margin-inline:auto">`,
};

describe("the canvas picture", () => {
  it("nothing inside the canvas takes a tab stop or a pointer event", async () => {
    ({ unmount } = await mountI18n(canvas()));
    const surface = document.querySelector<HTMLElement>(".editor-canvas")!;
    const group = document.querySelector<HTMLElement>(
      '[role="group"][aria-label="Slide canvas"]',
    )!;
    const picture = surface.parentElement!;
    // The wrapper holds the surface alone and is inert: no focus, no
    // pointer event, no find-in-page inside it.
    expect(picture.dataset.slot).toBe("canvas-picture");
    expect(picture.hasAttribute("inert")).toBe(true);
    expect([...picture.children]).toEqual([surface]);
    // In the canvas box beside the overlay, which is not inert.
    const box = picture.parentElement!;
    expect(box.dataset.slot).toBe("canvas-box");
    expect([...box.children]).toEqual([picture, group]);
    expect(group.closest("[inert]")).toBe(null);
    const buttons = [...group.querySelectorAll("button")];
    expect(buttons).toHaveLength(1);
    for (const button of buttons) expect(button.closest("[inert]")).toBe(null);
  });

  for (const format of ["16x9", "21x9"] as const satisfies ScreenFormat[])
    it(`.editor-canvas keeps its classes and inline style (${format})`, () => {
      const html = renderI18n(
        canvas({ slide: slide([]), primaryFormat: format, format }),
      );
      // The wrapper carries no class and no style of its own; the
      // surface's tag is unchanged inside it.
      expect(
        html.match(
          /<div data-slot="canvas-picture"[^>]*><div class="editor-canvas"[^>]*>/,
        )?.[0],
      ).toBe(`<div data-slot="canvas-picture" inert="">${SURFACE[format]}`);
    });
});

describe("Cmd/Ctrl+S during a drag (#1455)", () => {
  it("ends the drag first and says so; the save goes on and nothing is dropped after it", async () => {
    const actions: StudioAction[] = [];
    // jsdom has no pointer capture: the element that takes it records it.
    const captured = new Set<number>();
    const proto = HTMLElement.prototype as unknown as {
      setPointerCapture?: (id: number) => void;
      hasPointerCapture?: (id: number) => boolean;
      releasePointerCapture?: (id: number) => void;
    };
    proto.setPointerCapture = (id: number) => void captured.add(id);
    proto.hasPointerCapture = (id: number) => captured.has(id);
    proto.releasePointerCapture = (id: number) => void captured.delete(id);
    ({ unmount } = await mountI18n(
      canvas({
        selectedWidgetId: ID(21),
        dispatch: (action) => actions.push(action),
      }),
    ));
    const group = document.querySelector<HTMLElement>(
      '[role="group"][aria-label="Slide canvas"]',
    )!;
    group.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 1200, height: 675 }) as DOMRect;
    const widget = group.querySelector<HTMLButtonElement>("button")!;
    const pointer = (type: string, target: Element, x: number) =>
      act(async () => {
        target.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            button: 0,
            pointerId: 7,
            clientX: x,
            clientY: 40,
          }),
        );
      });
    await pointer("pointerdown", widget, 50);
    await pointer("pointermove", group, 450);
    // Dragging: the outline with the size follows the pointer.
    expect(group.querySelector('[data-slot="canvas-drop"]')).not.toBeNull();
    const save = new KeyboardEvent("keydown", {
      key: "s",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      widget.dispatchEvent(save);
    });
    // The drag is over and said to be; the key is left to the save.
    expect(actions.at(-1)).toEqual({
      type: "announce",
      text: "Drag cancelled to save. The widget stays where it was.",
    });
    expect(save.defaultPrevented).toBe(false);
    expect(group.querySelector('[data-slot="canvas-drop"]')).toBeNull();
    // The pointer let go meanwhile: nothing is dropped on the frozen draft.
    await pointer("pointerup", group, 450);
    expect(actions.some((action) => action.type === "placeWidget")).toBe(false);
    // Let go with the drag: no capture is left behind.
    expect(captured.size).toBe(0);
    delete proto.setPointerCapture;
    delete proto.hasPointerCapture;
    delete proto.releasePointerCapture;
  });
});
