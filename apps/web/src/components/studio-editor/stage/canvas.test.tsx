import { describe, expect, it } from "vitest";
import type {
  DashboardSettings,
  DashboardWidget,
  Dashboard,
} from "@netrics/contracts";
import { BUILTIN_THEMES, STUDIO_GRID } from "@netrics/domain";
import type { StudioSlide } from "@/lib/studio-document";
import { gridMetrics } from "@/lib/studio-grid";
import type { StudioEnv } from "@/lib/studio-widgets";
import { EditorCanvas } from "./editor-canvas";
import { dragOutline } from "../stage/canvas-geometry";
import { canvasKeyAction, clipboardKey } from "../stage/canvas-keys";
import type { CanvasDrag } from "../studio-types";
import { renderI18n } from "@/lib/i18n/test-render";
import type { UnreadableLabel } from "@/lib/studio-readability";
import { incomingLabel } from "../rail/use-add-widget-drag";
import { WidgetClipboardBar } from "../canvas-extras";

// The canvas and its overlay (web UI redesign, stage 5, Task 3:
// editor-canvas.test.tsx and the canvas cases of studio-editor.test.tsx
// and canvas-extras.test.tsx, unchanged). Rewritten with the stage (Tasks
// 9 and 11).

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function text(id: number, x: number, y: number): DashboardWidget {
  return {
    type: "text",
    id: ID(id),
    x,
    y,
    w: 4,
    h: 2,
    title: id === 21 ? "Notes" : null,
    text: "Hello",
    options: { size: "body", align: "start" },
  };
}

const widgets = [text(21, 0, 0), text(22, 6, 0)];

const slide: StudioSlide = {
  id: ID(2),
  name: null,
  durationSeconds: null,
  enabled: true,
  background: null,
  logoImageId: null,
  scope: {},
  widgets,
};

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
  timeZone: "Europe/Berlin",
  fontScale: 1,
  showHeader: true,
  metrics: new Map(),
  connections: {},
  images: new Map(),
};

function render(
  selectedWidgetId: string | null,
  initialDrag: CanvasDrag | null = null,
) {
  return renderI18n(
    <EditorCanvas
      slide={slide}
      dashboardName="Overview"
      settings={settings}
      tokens={BUILTIN_THEMES.netrics_dark.tokens}
      env={env}
      selectedWidgetId={selectedWidgetId}
      widgetsWithProblems={new Set()}
      dispatch={() => undefined}
      initialDrag={initialDrag}
    />,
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

const key = (k: string, extra: Partial<Record<string, boolean>> = {}) => ({
  key: k,
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  ...extra,
});

describe("canvas keys", () => {
  it("moves with arrows and resizes with Shift+arrows", () => {
    expect(canvasKeyAction(key("ArrowRight"), "w")).toEqual({
      type: "nudgeWidget",
      widgetId: "w",
      dx: 1,
      dy: 0,
    });
    expect(canvasKeyAction(key("ArrowUp"), "w")).toEqual({
      type: "nudgeWidget",
      widgetId: "w",
      dx: 0,
      dy: -1,
    });
    expect(canvasKeyAction(key("ArrowLeft", { shiftKey: true }), "w")).toEqual({
      type: "resizeWidgetBy",
      widgetId: "w",
      dw: -1,
      dh: 0,
    });
    expect(canvasKeyAction(key("ArrowDown", { shiftKey: true }), "w")).toEqual({
      type: "resizeWidgetBy",
      widgetId: "w",
      dw: 0,
      dh: 1,
    });
  });

  it("deletes with Delete or Backspace and deselects with Escape", () => {
    expect(canvasKeyAction(key("Delete"), "w")).toEqual({
      type: "deleteWidget",
      widgetId: "w",
    });
    expect(canvasKeyAction(key("Backspace"), "w")?.type).toBe("deleteWidget");
    expect(canvasKeyAction(key("Escape"), "w")).toEqual({
      type: "selectWidget",
      widgetId: null,
    });
  });

  it("leaves modified keys and other keys to the page", () => {
    expect(canvasKeyAction(key("ArrowUp", { altKey: true }), "w")).toBe(null);
    expect(canvasKeyAction(key("ArrowUp", { metaKey: true }), "w")).toBe(null);
    expect(canvasKeyAction(key("z", { ctrlKey: true }), "w")).toBe(null);
    expect(canvasKeyAction(key("a"), "w")).toBe(null);
    expect(canvasKeyAction(key("Enter"), "w")).toBe(null);
  });
});

describe("drag outline", () => {
  it("shows the size and target cell where the widget may go", () => {
    expect(
      dragOutline(drag({ x: 1, y: 3, w: 4, h: 2 }), widgets, "en"),
    ).toEqual({
      placement: { x: 1, y: 3, w: 4, h: 2 },
      blocked: false,
      label: "4 × 2 · column 2, row 4",
    });
  });

  it("is blocked, naming the widget in the way, over another widget", () => {
    expect(
      dragOutline(drag({ x: 4, y: 0, w: 4, h: 2 }), widgets, "en"),
    ).toEqual({
      placement: { x: 4, y: 0, w: 4, h: 2 },
      blocked: true,
      label: "4 × 2 · overlaps Text",
    });
  });
});

describe("editor canvas", () => {
  it("makes every widget focusable with its place, size and key help", () => {
    const html = render(null);
    expect(html).toContain(
      'aria-label="Notes (text), column 1, row 1, 4 by 2 cells"',
    );
    expect(html).toContain('aria-describedby="editor-canvas-help"');
    expect(html).toContain("Arrow keys move the widget by one cell");
    expect(html).not.toContain("data-handle");
    expect(html).not.toContain('data-slot="canvas-drop"');
  });

  it("gives the selected widget eight resize handles", () => {
    const html = render(ID(21));
    expect(html.match(/data-handle="/g)).toHaveLength(8);
    for (const handle of ["n", "ne", "e", "se", "s", "sw", "w", "nw"]) {
      expect(html).toContain(`data-handle="${handle}"`);
    }
  });

  it("shows the grid and a live outline with the size while dragging", () => {
    const html = render(ID(21), drag({ x: 1, y: 3, w: 4, h: 2 }));
    expect(html.match(/data-slot="canvas-grid-cell"/g)).toHaveLength(
      STUDIO_GRID.columns * STUDIO_GRID.rows,
    );
    expect(html).toMatch(/data-slot="canvas-drop" aria-hidden/);
    expect(html).toContain("4 × 2 · column 2, row 4");
    expect(html).toContain('data-dragging="true"');
  });

  it("draws the outline in the warning colour where it would overlap", () => {
    const html = render(ID(21), drag({ x: 4, y: 0, w: 4, h: 2 }));
    expect(html).toContain('data-slot="canvas-drop" data-blocked="true"');
  });
});

describe("the canvas in the Studio", () => {
  const ID = (n: number) =>
    `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

  const dark = BUILTIN_THEMES.netrics_dark.tokens;

  const noop = () => undefined;

  const textWidget: DashboardWidget = {
    type: "text",
    id: ID(21),
    x: 0,
    y: 0,
    w: 4,
    h: 2,
    title: null,
    text: "## Hello",
    options: { size: "body", align: "start" },
  };

  function slide(n: number, extra: Partial<StudioSlide> = {}): StudioSlide {
    return {
      id: ID(n),
      name: null,
      durationSeconds: null,
      enabled: true,
      background: null,
      logoImageId: null,
      scope: {},
      widgets: [],
      ...extra,
    };
  }

  const dashboard: Dashboard = {
    id: ID(1),
    name: "Overview",
    projectId: null,
    version: 1,
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    archivedAt: null,
    settings: {
      showHeader: true,
      autoAdvance: true,
      defaultSlideSeconds: 20,
      transition: "fade",
      themeBuiltin: "netrics_dark",
      themeId: null,
      accentColor: null,
      logoImageId: null,
    },
    primaryFormat: "16x9",
    slides: [
      {
        ...slide(2, { widgets: [textWidget] }),
        position: 0,
        layouts: [],
        formatWarnings: [],
      },
    ],
    tiles: [],
  };

  const env: StudioEnv = {
    workspaceId: ID(3),
    timeZone: "Europe/Berlin",
    fontScale: 1,
    showHeader: true,
    metrics: new Map(),
    connections: {},
    images: new Map(),
  };

  describe("editor canvas", () => {
    it("puts a focusable, labelled handle on every widget", () => {
      const html = renderI18n(
        <EditorCanvas
          slide={slide(2, { widgets: [textWidget] })}
          dashboardName="Overview"
          settings={dashboard.settings}
          tokens={dark}
          env={env}
          selectedWidgetId={ID(21)}
          widgetsWithProblems={new Set([ID(21)])}
          dispatch={noop}
        />,
      );
      expect(html).toContain(
        'aria-label="Text, column 1, row 1, 4 by 2 cells, has a problem"',
      );
      expect(html).toContain('aria-pressed="true"');
      expect(html).toContain('data-problem="true"');
      // The live renderer draws the widget underneath.
      expect(html).toContain("Hello");
    });
  });
});

describe("canvas additions (#241)", () => {
  const ID = (n: number) =>
    `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

  const dark = BUILTIN_THEMES.netrics_dark.tokens;

  const noop = () => undefined;

  const text: DashboardWidget = {
    type: "text",
    id: ID(21),
    x: 0,
    y: 0,
    w: 4,
    h: 2,
    title: "Notes",
    text: "Hello",
    options: { size: "body", align: "start" },
  };

  const slide: StudioSlide = {
    id: ID(2),
    name: null,
    durationSeconds: null,
    enabled: true,
    background: null,
    logoImageId: null,
    scope: {},
    widgets: [text],
  };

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
    timeZone: "Europe/Berlin",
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
    label: "A long title",
    fit: { fits: false, titleLines: 3, resourceLines: 0 },
    fitsAtWidth: 6,
    hint: "The title is cut off on TVs. Make it 6 cells wide or shorten the title.",
  };

  function canvas(extra: Partial<Parameters<typeof EditorCanvas>[0]> = {}) {
    return renderI18n(
      <EditorCanvas
        slide={slide}
        dashboardName="Overview"
        settings={settings}
        tokens={dark}
        env={env}
        selectedWidgetId={null}
        widgetsWithProblems={new Set()}
        dispatch={noop}
        {...extra}
      />,
    );
  }

  describe("readability badges", () => {
    it("marks a widget whose label is cut off and says why in its name", () => {
      const html = canvas({ unreadable: new Map([[ID(21), cut]]) });
      expect(html).toContain('data-cut="true"');
      expect(html).toContain(">Label cut off</span>");
      expect(html).toContain('data-kind="cut"');
      expect(html).toContain(
        `aria-label="Notes (text), column 1, row 1, 4 by 2 cells. ${cut.hint}"`,
      );
    });

    it("spells out the fix on the selected widget", () => {
      const html = canvas({
        unreadable: new Map([[ID(21), cut]]),
        selectedWidgetId: ID(21),
      });
      expect(html).toContain(`>${cut.hint}</span>`);
    });

    it("says when a text widget's text is cut off", () => {
      const html = canvas({
        unreadable: new Map([
          [
            ID(21),
            {
              ...cut,
              kind: "text" as const,
              hint: "The text is cut off on TVs. Make it 3 × 2 cells or shorten the text.",
            },
          ],
        ]),
      });
      expect(html).toContain(">Text cut off</span>");
    });

    it("shows no badge on readable widgets", () => {
      expect(canvas()).not.toContain('data-slot="canvas-badge"');
    });
  });

  describe("a new widget dragged from the add menu", () => {
    it("shows the grid and its outline on the canvas", () => {
      const placement = { x: 4, y: 3, w: 4, h: 2 };
      const html = canvas({
        incoming: {
          placement,
          blocked: false,
          label: incomingLabel(placement, false, "en"),
        },
      });
      expect(html).toMatch(/data-slot="canvas-drop" aria-hidden/);
      expect(html).toContain("4 × 2 · column 5, row 4");
      expect(html).toContain('data-slot="canvas-grid-cell"');
      expect(html).toContain("data-editor-overlay");
    });

    it("is in the warning colour where there is no room", () => {
      const placement = { x: 0, y: 0, w: 4, h: 2 };
      const html = canvas({
        incoming: {
          placement,
          blocked: true,
          label: incomingLabel(placement, true, "en"),
        },
      });
      expect(html).toContain('data-blocked="true"');
      expect(html).toContain("4 × 2 · no room here");
    });
  });

  describe("widget clipboard", () => {
    const key = (k: string, extra: Partial<KeyboardEvent> = {}) => ({
      key: k,
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      ...extra,
    });

    it("maps Cmd/Ctrl+C, V and D", () => {
      expect(clipboardKey(key("c", { metaKey: true }))).toBe("copy");
      expect(clipboardKey(key("V", { ctrlKey: true }))).toBe("paste");
      expect(clipboardKey(key("d", { metaKey: true }))).toBe("duplicate");
      expect(clipboardKey(key("d"))).toBe(null);
      expect(clipboardKey(key("z", { metaKey: true }))).toBe(null);
      expect(clipboardKey(key("c", { metaKey: true, shiftKey: true }))).toBe(
        null,
      );
    });

    it("offers buttons with their shortcuts, enabled when they apply", () => {
      const none = renderI18n(
        <WidgetClipboardBar
          selected={null}
          clipboard={null}
          onCopy={noop}
          onPaste={noop}
          onDuplicate={noop}
        />,
      );
      expect(none.match(/disabled=""/g)).toHaveLength(3);
      const ready = renderI18n(
        <WidgetClipboardBar
          selected={text}
          clipboard={text}
          onCopy={noop}
          onPaste={noop}
          onDuplicate={noop}
        />,
      );
      expect(ready).not.toContain("disabled");
      expect(ready).toContain('aria-keyshortcuts="Control+D Meta+D"');
      expect(ready).toContain('title="Paste Notes (text)"');
    });
  });
});
