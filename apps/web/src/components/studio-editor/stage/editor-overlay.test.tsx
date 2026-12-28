// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import type { DashboardSettings, DashboardWidget } from "@netrics/contracts";
import {
  BUILTIN_THEMES,
  STUDIO_GRID,
  type ScreenFormat,
} from "@netrics/domain";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import type { StudioSlide } from "@/lib/studio-document";
import { gridMetrics } from "@/lib/studio-grid";
import type { UnreadableLabel } from "@/lib/studio-readability";
import type { StudioEnv } from "@/lib/studio-widgets";

import type { CanvasDrag } from "../shared/studio-types";
import { EditorCanvas } from "./editor-canvas";

// The canvas box and its editing overlay (web UI redesign, stage 5;
// spec "The editing overlay" and the tv.css exception, change 1):
// the overlay is a sibling of the unchanged `.editor-canvas` (in its
// inert picture wrapper, #1461), never inside it, and says each part's state in roles and attributes.

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function text(id: number, x: number, y: number, w = 4): DashboardWidget {
  return {
    type: "text",
    id: ID(id),
    x,
    y,
    w,
    h: 2,
    title: `Card ${id}`,
    text: "Hello",
    options: { size: "body", align: "start" },
  };
}

const slide = (widgets: DashboardWidget[]): StudioSlide => ({
  id: ID(2),
  name: null,
  durationSeconds: null,
  enabled: true,
  background: null,
  logoImageId: null,
  scope: {},
  widgets,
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

const cut: UnreadableLabel = {
  kind: "label",
  slideId: ID(2),
  widgetId: ID(21),
  label: "Card 21",
  fit: { fits: false, titleLines: 3, resourceLines: 0 },
  fitsAtWidth: 6,
  hint: "The title is cut off on TVs. Make it 6 cells wide or shorten the title.",
};

type Props = Parameters<typeof EditorCanvas>[0];

function canvas(extra: Partial<Props> = {}) {
  return (
    <EditorCanvas
      slide={slide([text(21, 0, 0), text(22, 6, 0)])}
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

function drag(placement: CanvasDrag["placement"]): CanvasDrag {
  return {
    widgetId: ID(21),
    handle: "move",
    pointerId: 1,
    startX: 0,
    startY: 0,
    start: { x: 0, y: 0, w: 4, h: 2 },
    placement,
    moved: true,
    metrics: gridMetrics({ width: 1920, height: 1080 }, true),
  };
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
});

async function mount(extra: Partial<Props> = {}) {
  ({ unmount } = await mountI18n(canvas(extra)));
  const group = document.querySelector<HTMLElement>(
    '[role="group"][aria-label="Slide canvas"]',
  )!;
  expect(group).not.toBeNull();
  return group;
}

const widget = (group: HTMLElement, n: number) =>
  group.querySelector<HTMLButtonElement>(`button[data-widget-id="${ID(n)}"]`)!;

// Today's string, pasted (c8d50d82): the class, the
// theme's variables and, for a format other than 16:9, the sizing.
const STYLE =
  "--t-background:#07090c;--t-surface:#11141a;--t-border:#23272e;--t-text:#e6e9ed;--t-label:#c5cad3;--t-muted:#8a919c;--t-accent:#7aa2f7;--t-up:#9fd6a8;--t-down:#f0a3a3;--t-warning:#e3b341;--t-chart-line:#7aa2f7;--t-chart-fill:#7aa2f7;--t-font-scale:1";
const SURFACE: Record<"16x9" | "21x9", string> = {
  "16x9": `<div class="editor-canvas" data-format="16x9" style="${STYLE}">`,
  "21x9": `<div class="editor-canvas" data-format="21x9" style="${STYLE};width:100%;max-width:calc(70vh * 2520 / 1080);margin-inline:auto">`,
};

describe("the canvas box", () => {
  it("the overlay is a sibling of .editor-canvas's picture, not a child", async () => {
    const group = await mount({ selectedWidgetId: ID(21) });
    const surface = document.querySelector<HTMLElement>(".editor-canvas")!;
    // The surface's inert picture wrapper (#1461), then the box.
    const picture = surface.parentElement!;
    expect(picture.dataset.slot).toBe("canvas-picture");
    const box = picture.parentElement!;
    expect(box.dataset.slot).toBe("canvas-box");
    // Two siblings in the box: the surface's picture, then the overlay
    // over it.
    expect([...box.children]).toEqual([picture, group]);
    // Nothing of the overlay is inside the surface root.
    expect(surface.querySelector("[role=group], button, [data-handle]")).toBe(
      null,
    );
    expect(surface.contains(group)).toBe(false);
    // The group is focusable from code only (Escape, a deleted widget).
    expect(group.tabIndex).toBe(-1);
    expect(group.hasAttribute("data-editor-overlay")).toBe(true);
  });

  for (const format of ["16x9", "21x9"] as const satisfies ScreenFormat[])
    it(`.editor-canvas keeps its inline style (${format})`, () => {
      const html = renderI18n(
        canvas({
          slide: slide([]),
          primaryFormat: format,
          format,
        }),
      );
      expect(html.match(/<div class="editor-canvas"[^>]*>/)?.[0]).toBe(
        SURFACE[format],
      );
      // The box repeats the canvas's sizing, so both have one box.
      expect(html).toMatch(
        format === "16x9"
          ? /^<div data-slot="canvas-box" class="relative flex-none">/
          : /^<div data-slot="canvas-box" class="relative flex-none" style="width:100%;max-width:calc\(70vh \* 2520 \/ 1080\);margin-inline:auto">/,
      );
    });
});

describe("the overlay's parts", () => {
  it("at rest: faint grid lines on the free cells, every widget a named button, no handle", async () => {
    const group = await mount();
    const lines = group.querySelectorAll('[data-slot="canvas-gridline"]');
    // Two 4 × 2 widgets cover 16 of the 96 cells.
    expect(lines).toHaveLength(STUDIO_GRID.columns * STUDIO_GRID.rows - 16);
    expect(lines[0]!.closest('[aria-hidden="true"]')).not.toBeNull();
    const first = widget(group, 21);
    expect(first.getAttribute("aria-label")).toBe(
      "Card 21 (text), column 1, row 1, 4 by 2 cells",
    );
    expect(first.getAttribute("aria-pressed")).toBe("false");
    for (const name of ["selected", "problem", "dragging", "cut", "review"])
      expect(first.hasAttribute(`data-${name}`)).toBe(false);
    expect(group.querySelector("[data-handle]")).toBeNull();
    expect(group.querySelector('[data-slot="canvas-drop"]')).toBeNull();
    // The key help describes every widget, inside the group.
    const help = document.getElementById(
      first.getAttribute("aria-describedby")!,
    )!;
    expect(group.contains(help)).toBe(true);
    expect(help.textContent).toContain("Arrow keys move the widget");
  });

  it("selected, with a problem: pressed, marked, with eight handles", async () => {
    const group = await mount({
      selectedWidgetId: ID(21),
      widgetsWithProblems: new Set([ID(21)]),
    });
    const first = widget(group, 21);
    expect(first.getAttribute("aria-pressed")).toBe("true");
    expect(first.dataset.selected).toBe("true");
    expect(first.dataset.problem).toBe("true");
    expect(widget(group, 22).hasAttribute("data-selected")).toBe(false);
    const handles = [...first.querySelectorAll("[data-handle]")];
    expect(handles.map((handle) => handle.getAttribute("data-handle"))).toEqual(
      ["n", "ne", "e", "se", "s", "sw", "w", "nw"],
    );
    for (const handle of handles)
      expect(handle.getAttribute("aria-hidden")).toBe("true");
  });

  it("while dragging: the dashed grid, the dragged widget marked, the outline with its readout", async () => {
    const group = await mount({
      selectedWidgetId: ID(21),
      initialDrag: drag({ x: 1, y: 3, w: 4, h: 2 }),
    });
    expect(group.dataset.moving).toBe("true");
    expect(
      group.querySelectorAll('[data-slot="canvas-grid-cell"]'),
    ).toHaveLength(STUDIO_GRID.columns * STUDIO_GRID.rows);
    expect(group.querySelector('[data-slot="canvas-gridline"]')).toBeNull();
    expect(widget(group, 21).dataset.dragging).toBe("true");
    const drop = group.querySelector<HTMLElement>('[data-slot="canvas-drop"]')!;
    expect(drop.hasAttribute("data-blocked")).toBe(false);
    expect(drop.getAttribute("aria-hidden")).toBe("true");
    expect(
      drop.querySelector('[data-slot="canvas-readout"]')!.textContent,
    ).toBe("4 × 2 · column 2, row 4");
  });

  it("a blocked drop is marked and says why", async () => {
    const group = await mount({
      selectedWidgetId: ID(21),
      initialDrag: drag({ x: 4, y: 0, w: 4, h: 2 }),
    });
    const drop = group.querySelector<HTMLElement>('[data-slot="canvas-drop"]')!;
    expect(drop.dataset.blocked).toBe("true");
    expect(drop.textContent).toBe("4 × 2 · overlaps Card 22 (text)");
  });

  it("a cut-off label: a badge at rest, the fix spelled out when selected", async () => {
    let group = await mount({ unreadable: new Map([[ID(21), cut]]) });
    let first = widget(group, 21);
    expect(first.dataset.cut).toBe("true");
    let badge = first.querySelector<HTMLElement>('[data-slot="canvas-badge"]')!;
    expect(badge.dataset.kind).toBe("cut");
    expect(badge.textContent).toBe("Label cut off");
    expect(badge.getAttribute("aria-hidden")).toBe("true");
    // The hint is in the button's name, for everyone.
    expect(first.getAttribute("aria-label")).toContain(cut.hint);
    expect(widget(group, 22).querySelector('[data-slot="canvas-badge"]')).toBe(
      null,
    );
    await unmount!();
    group = await mount({
      unreadable: new Map([[ID(21), cut]]),
      selectedWidgetId: ID(21),
    });
    first = widget(group, 21);
    badge = first.querySelector<HTMLElement>('[data-slot="canvas-badge"]')!;
    expect(badge.dataset.kind).toBe("hint");
    expect(badge.textContent).toBe(cut.hint);
  });

  it("a widget to review on a custom page: marked, badged and named", async () => {
    const group = await mount({
      primaryFormat: "16x9",
      format: "9x16",
      layout: {
        placements: [{ id: ID(21), x: 0, y: 0, w: 4, h: 2 }],
        review: new Set([ID(21)]),
      },
    });
    const first = widget(group, 21);
    expect(first.dataset.review).toBe("true");
    const badge = first.querySelector<HTMLElement>(
      '[data-slot="canvas-badge"]',
    )!;
    expect(badge.dataset.kind).toBe("review");
    expect(badge.textContent).toBe("To review");
    expect(first.getAttribute("aria-label")).toContain(
      "Placed automatically, to review",
    );
  });

  it("an empty slide says so in the overlay", async () => {
    const group = await mount({ slide: slide([]) });
    const empty = group.querySelector<HTMLElement>(
      '[data-slot="canvas-empty"]',
    )!;
    expect(empty.textContent).toBe(
      "This slide is empty. Add a widget from “Add widget”.",
    );
    expect(group.querySelector("button")).toBeNull();
  });
});

// The stage's box and its empty slide.
describe("in the stage", () => {
  for (const format of ["16x9", "21x9"] as const satisfies ScreenFormat[])
    it(`the box takes the stage's fit; .editor-canvas keeps its inline style (${format})`, () => {
      const html = renderI18n(
        canvas({
          slide: slide([]),
          primaryFormat: format,
          format,
          fit: { width: 1244, height: 699.75 },
        }),
      );
      expect(html.match(/<div class="editor-canvas"[^>]*>/)?.[0]).toBe(
        SURFACE[format],
      );
      // A format other than 16:9 keeps the canvas's height cap on the box.
      expect(html).toMatch(
        format === "16x9"
          ? /^<div data-slot="canvas-box" class="relative flex-none" style="width:1244px">/
          : /^<div data-slot="canvas-box" class="relative flex-none" style="width:1244px;max-width:calc\(70vh \* 2520 \/ 1080\)">/,
      );
    });

  it("an empty slide shows the empty state, whose Add widget asks for the add list", async () => {
    let asked = 0;
    const group = await mount({
      slide: slide([]),
      onAddWidget: () => {
        asked += 1;
      },
    });
    const empty = group.querySelector<HTMLElement>(
      '[data-slot="canvas-empty"]',
    )!;
    expect(empty.querySelector('[data-slot="empty-state"]')?.textContent).toBe(
      "This slide is emptyAdd a widget from the list, or drag one here.Add widget",
    );
    const add = [...empty.querySelectorAll("button")].find(
      (button) => button.textContent === "Add widget",
    )!;
    add.click();
    expect(asked).toBe(1);
  });

  it("on a canvas lower than 280 px the empty state takes its short form, by a container query on the canvas's height", async () => {
    const group = await mount({
      slide: slide([]),
      fit: { width: 310, height: 174.375 },
      onAddWidget: () => undefined,
    });
    const empty = group.querySelector<HTMLElement>(
      '[data-slot="canvas-empty"]',
    )!;
    // The canvas's box is the container the query reads (CSS,
    // not a measurement, so the first paint is right).
    expect(empty.className).toContain("[container:canvas-empty/size]");
    const [short, whole] = [...empty.children] as HTMLElement[];
    // The short form: the title and the button, one line; shown only
    // below 280 px of canvas height.
    expect(short!.textContent).toBe("This slide is emptyAdd widget");
    expect(short!.className).toContain("hidden");
    expect(short!.className).toContain(
      "[@container_canvas-empty_(height<264px)]:flex",
    );
    // The whole empty state, hidden there.
    expect(whole!.querySelector('[data-slot="empty-state"]')).not.toBeNull();
    expect(whole!.className).toContain(
      "[@container_canvas-empty_(height<264px)]:hidden",
    );
  });

  it("a widget dragged in over an empty slide: its outline shows, the empty state steps aside", async () => {
    const placement = { x: 4, y: 3, w: 4, h: 2 };
    const group = await mount({
      slide: slide([]),
      onAddWidget: () => undefined,
      incoming: {
        placement,
        blocked: false,
        label: "4 × 2 · column 5, row 4",
      },
    });
    expect(group.querySelector('[data-slot="canvas-drop"]')).not.toBeNull();
    expect(group.querySelector('[data-slot="canvas-empty"]')).toBeNull();
  });

  it("a custom format's empty page keeps its own words, no button", async () => {
    const group = await mount({
      slide: slide([text(21, 0, 0)]),
      primaryFormat: "16x9",
      format: "9x16",
      layout: { placements: [], review: new Set() },
      onAddWidget: () => undefined,
    });
    expect(group.querySelector('[data-slot="canvas-empty"]')?.textContent).toBe(
      "Nothing on this page yet. Move a widget here or remove the page.",
    );
    expect(group.querySelector('[data-slot="empty-state"]')).toBeNull();
  });

  it("hovering the selected widget keeps its outer ring at full strength", async () => {
    const group = await mount({ selectedWidgetId: ID(21) });
    const classes = widget(group, 21).className.split(" ");
    expect(classes).toContain("hover:ring-surface");
    expect(classes).not.toContain("hover:ring-surface/60");
    // Not selected: the faint halo on hover, as before.
    expect(widget(group, 22).className.split(" ")).toContain(
      "hover:ring-surface/60",
    );
  });

  it("the readout is on the type scale", async () => {
    const group = await mount({
      selectedWidgetId: ID(21),
      initialDrag: drag({ x: 1, y: 3, w: 4, h: 2 }),
    });
    const readout = group
      .querySelector('[data-slot="canvas-readout"]')!
      .className.split(" ");
    expect(readout).toContain("text-sm");
    expect(readout.filter((name) => /^(text|leading)-\[/.test(name))).toEqual(
      [],
    );
  });

  it("the hint, which wraps, is a box; the one-line marks stay pills", async () => {
    const group = await mount({
      unreadable: new Map([[ID(21), cut]]),
      selectedWidgetId: ID(21),
    });
    const hint = widget(group, 21)
      .querySelector('[data-slot="canvas-badge"]')!
      .className.split(" ");
    expect(hint).toContain("rounded-small");
    expect(hint).not.toContain("rounded-full");
    await unmount!();
    const resting = await mount({ unreadable: new Map([[ID(21), cut]]) });
    expect(
      widget(resting, 21)
        .querySelector('[data-slot="canvas-badge"]')!
        .className.split(" "),
    ).toContain("rounded-full");
  });
});
