// @vitest-environment jsdom
import { act, useReducer, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dashboard, DashboardWidget } from "@netrics/contracts";
import { BUILTIN_THEMES } from "@netrics/domain";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import type { Notice } from "@/lib/notify/notice-queue";
import {
  createStudioReducer,
  initialStudioState,
  type StudioAction,
  type StudioDocument,
  type StudioSlide,
  type StudioState,
} from "@/lib/studio-document";
import { autoAsCustom, toSlideLayout } from "@/lib/studio-layouts";
import type { StudioEnv } from "@/lib/studio-widgets";

import {
  click,
  descriptions,
  settle,
  stubLayout,
  waitFor,
} from "../rail/test-dom";
import { useRemovalNoticeFor } from "../session/use-removal-notice";
import { CustomFormatEditor } from "./custom-format";
import { EditorCanvas } from "./editor-canvas";

// The custom layout editor of a format (ADR 0017 section 4, #284; web UI
// redesign, stage 5; spec "Custom formats"): its head, pages,
// Back to auto with a notice and Undo (call 31), the review line, the
// hidden list, in English and German.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function text(id: number, x: number, y: number, w = 3, h = 2): DashboardWidget {
  return {
    type: "text",
    id: ID(id),
    x,
    y,
    w,
    h,
    title: `Card ${id}`,
    text: `Card ${id}`,
    options: { size: "body", align: "start" },
  };
}

function chart(id: number, x: number): DashboardWidget {
  return {
    type: "line",
    id: ID(id),
    x,
    y: 2,
    w: 6,
    h: 6,
    title: `Chart ${id}`,
    connectionId: ID(9),
    metricKey: "downloads",
    aggregation: "sum",
    period: "last_7_days",
    dimensions: {},
    displayCurrency: null,
    resourceName: null,
    allResourcesName: null,
    options: { showPrevious: false, showAxis: true },
  } as DashboardWidget;
}

/** Four cards over two charts: two pages in 9:16. */
const WIDGETS = [
  text(11, 0, 0),
  text(12, 3, 0),
  text(13, 6, 0),
  text(14, 9, 0),
  chart(15, 0),
  chart(16, 6),
];

const auto = autoAsCustom({ widgets: WIDGETS }, "16x9", "9x16");
/** 9:16 by hand: card 12 hidden, card 11 placed automatically. */
const custom = {
  ...auto,
  placements: auto.placements.map((placement) =>
    placement.id === ID(12)
      ? { ...placement, hidden: true }
      : placement.id === ID(11)
        ? { ...placement, autoPlaced: true }
        : placement,
  ),
};

const slide: StudioSlide = {
  id: ID(2),
  name: "Sales",
  durationSeconds: null,
  enabled: true,
  background: null,
  logoImageId: null,
  scope: {},
  widgets: WIDGETS,
  layouts: [toSlideLayout("9x16", custom)],
};

const document_: StudioDocument = {
  name: "Overview",
  projectId: null,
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
  slides: [slide],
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

const noop = () => undefined;

function editor(
  locale: "en" | "de",
  selected: string | null = ID(11),
  props: {
    page?: number;
    dispatch?: (action: StudioAction) => void;
    notifyRemoval?: (input: { text: string }) => void;
  } = {},
) {
  return (
    <CustomFormatEditor
      slide={slide}
      format="9x16"
      primaryFormat="16x9"
      page={props.page ?? 0}
      document={document_}
      settings={document_.settings}
      tokens={BUILTIN_THEMES.netrics_dark.tokens}
      env={env}
      selectedWidgetId={selected}
      widgetsWithProblems={new Set()}
      warnings={new Map()}
      panelId="stage"
      dispatch={props.dispatch ?? noop}
      onPage={noop}
      notifyRemoval={props.notifyRemoval ?? noop}
      onShowElsewhere={noop}
    />
  );
}

describe("CustomFormatEditor", () => {
  it("edits the format's pages on its own grid, under its head", () => {
    const html = renderI18n(editor("en"));
    expect(html).toContain('data-format="9x16"');
    expect(html).toContain("9:16 arranged by hand for this slide");
    expect(html).toMatch(/role="tablist"[^>]*aria-label="Pages"/);
    // Each page tab reads "Page 1 of 2", its name too.
    expect(html).toMatch(/aria-selected="true"[^>]*>Page 1 of 2</);
    expect(html).toMatch(/role="tab"[^>]*>Page 2 of 2</);
    expect(html).toContain('aria-label="Add page"');
    expect(html).toContain('aria-label="Remove page 1"');
    expect(html).toContain(">Back to auto<");
    // The page label in the canvas header.
    expect(html).toContain("1/2");
  });

  it("shows review flags and hidden widgets; the selected widget's place is the Layout tab's", () => {
    const html = renderI18n(editor("en"));
    expect(html).toContain("1 widget was placed for you. Check it.");
    expect(html).toContain(">Looks good for all<");
    expect(html).toContain('data-review="true"');
    expect(html).toContain("Placed automatically, to review");
    // Card 11 is selected and flagged.
    // Looks good, Hide in and the page of the selected widget are the
    // inspector's Layout tab's: not repeated here.
    expect(html).not.toContain(">Looks good<");
    expect(html).not.toContain('aria-label="Move to page"');
    expect(html).toContain('aria-label="Hidden in 9:16"');
    expect(html).toContain(
      'Show in 9:16<span class="sr-only">: Card 12 (text)</span>',
    );
    // The hidden card is not on the canvas.
    expect(html).not.toContain(`data-widget-id="${ID(12)}"`);
    // No native select (plan, "People and pages").
    expect(html).not.toContain("<select");
  });

  it("says it in German", () => {
    const html = renderI18n(editor("de"), "de");
    expect(html).toContain("9:16 für diese Folie von Hand angeordnet");
    expect(html).toContain('aria-label="Seite hinzufügen"');
    expect(html).toContain("Zurück zu automatisch");
    expect(html).toContain("1 Widget wurde für dich platziert. Prüf es.");
    expect(html).toContain("Passt so für alle");
    expect(html).toContain("In 9:16 ausgeblendet");
    expect(html).toContain("Automatisch platziert, zu prüfen");
  });

  it("renders nothing for a format laid out automatically", () => {
    const html = renderI18n(
      <CustomFormatEditor
        slide={{ ...slide, layouts: [] }}
        format="9x16"
        primaryFormat="16x9"
        page={0}
        document={document_}
        settings={document_.settings}
        tokens={BUILTIN_THEMES.netrics_dark.tokens}
        env={env}
        selectedWidgetId={null}
        widgetsWithProblems={new Set()}
        warnings={new Map()}
        panelId="stage"
        dispatch={noop}
        onPage={noop}
        notifyRemoval={noop}
        onShowElsewhere={noop}
      />,
    );
    expect(html).toBe("");
  });
});

describe("CustomFormatEditor in a document", () => {
  beforeEach(() => stubLayout());
  let unmount: (() => Promise<void>) | null = null;
  afterEach(async () => {
    await unmount?.();
    unmount = null;
    document.body.innerHTML = "";
  });

  const buttonText = (name: string) =>
    [...document.querySelectorAll<HTMLElement>("button")].find(
      (button) => button.textContent === name,
    ) ?? null;
  const buttonLabelled = (name: string) =>
    document.querySelector<HTMLElement>(`button[aria-label="${name}"]`);

  let next = 1000;
  const reducer = createStudioReducer(() => ID(next++));
  let shown: Notice[] = [];
  let latest: StudioState | null = null;

  function dashboard(): Dashboard {
    return {
      id: ID(1),
      name: "Overview",
      projectId: null,
      version: 1,
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
      archivedAt: null,
      settings: document_.settings,
      primaryFormat: "16x9",
      slides: [{ ...slide, position: 0, formatWarnings: [] }],
      tiles: [],
    } as unknown as Dashboard;
  }

  /** The editor on the Studio's reducer, with the stage's notice. */
  function Editor() {
    const [state, dispatch] = useReducer(reducer, null, () =>
      initialStudioState(dashboard(), "en"),
    );
    latest = state;
    const removed = useRemovalNoticeFor(state, dispatch, (notice) => {
      shown.push(notice);
      return { update: () => {}, dismiss: () => {} };
    });
    const current = state.draft.slides[0]!;
    const hasCustom = current.layouts?.some(
      (layout) => layout.format === "9x16",
    );
    return (
      <>
        <button type="button" id="stage-tab-9x16">
          9:16
        </button>
        {hasCustom ? (
          <CustomFormatEditor
            slide={current}
            format="9x16"
            primaryFormat="16x9"
            page={0}
            document={state.draft}
            settings={state.draft.settings}
            tokens={BUILTIN_THEMES.netrics_dark.tokens}
            env={env}
            selectedWidgetId={null}
            widgetsWithProblems={new Set()}
            warnings={new Map()}
            panelId="stage"
            dispatch={dispatch}
            onPage={noop}
            notifyRemoval={removed}
            onShowElsewhere={noop}
          />
        ) : null}
      </>
    );
  }

  beforeEach(() => {
    shown = [];
    latest = null;
  });

  const customOf = (state: StudioState) =>
    state.draft.slides[0]!.layouts?.find((layout) => layout.format === "9x16");

  it("Back to auto asks nothing, notifies, and Undo restores the custom layout", async () => {
    ({ unmount } = await mountI18n(<Editor />));
    const before = customOf(latest!);
    expect(before).toBeDefined();
    await click(buttonText("Back to auto")!);
    // No question: the layout is gone at once.
    expect(
      document.querySelector('[role="dialog"], [role="alertdialog"]'),
    ).toBeNull();
    expect(customOf(latest!)).toBeUndefined();
    // The focus goes to the format's tab, which stays.
    expect(document.activeElement?.id).toBe("stage-tab-9x16");
    // The notice offers Undo, which brings exactly that layout back.
    await waitFor(() => shown.length === 1);
    expect(shown[0]!.title).toBe("9:16 is arranged automatically again.");
    expect(shown[0]!.action?.label).toBe("Undo");
    shown[0]!.action!.onAction();
    await waitFor(() => customOf(latest!) !== undefined);
    expect(customOf(latest!)).toEqual(before);
    expect(buttonText("Back to auto")).not.toBeNull();
  });

  it("Remove page is disabled with its reason while the page holds widgets", async () => {
    const dispatch = vi.fn();
    ({ unmount } = await mountI18n(editor("en", null, { dispatch })));
    const remove = buttonLabelled("Remove page 1")!;
    // Focusable, with its reason; pressing it removes nothing.
    expect(remove.hasAttribute("disabled")).toBe(false);
    expect(remove.getAttribute("aria-disabled")).toBe("true");
    expect(descriptions(remove)).toContain(
      "Only an empty page can be removed.",
    );
    await click(remove);
    await settle(20);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("Remove page on an empty page says so with Undo and keeps the focus in the pages' line, on Add page", async () => {
    // Page 2 holds nothing: card 16 is moved onto page 1's place.
    const emptied = {
      ...custom,
      placements: custom.placements.map((placement) =>
        placement.page === 1 ? { ...placement, hidden: true } : placement,
      ),
    };
    const dispatch = vi.fn();
    const notifyRemoval = vi.fn();
    ({ unmount } = await mountI18n(
      <CustomFormatEditor
        slide={{ ...slide, layouts: [toSlideLayout("9x16", emptied)] }}
        format="9x16"
        primaryFormat="16x9"
        page={1}
        document={document_}
        settings={document_.settings}
        tokens={BUILTIN_THEMES.netrics_dark.tokens}
        env={env}
        selectedWidgetId={null}
        widgetsWithProblems={new Set()}
        warnings={new Map()}
        panelId="stage"
        dispatch={dispatch}
        onPage={noop}
        notifyRemoval={notifyRemoval}
        onShowElsewhere={noop}
      />,
    ));
    const remove = buttonLabelled("Remove page 2")!;
    expect(remove.getAttribute("aria-disabled")).toBeNull();
    remove.focus();
    await click(remove);
    expect(dispatch).toHaveBeenCalledWith({
      type: "removeLayoutPage",
      slideId: ID(2),
      format: "9x16",
      page: 1,
    });
    expect(notifyRemoval).toHaveBeenCalledWith({ text: "Page 2 removed." });
    expect(document.activeElement).toBe(buttonLabelled("Add page"));
  });

  it("another slide's warning, that slide laid out automatically: the stage shows it elsewhere", async () => {
    const other: StudioSlide = {
      ...slide,
      id: ID(3),
      name: "Costs",
      widgets: [text(21, 0, 0)],
      layouts: [],
    };
    const dispatch = vi.fn();
    const elsewhere = vi.fn();
    ({ unmount } = await mountI18n(
      <CustomFormatEditor
        slide={slide}
        format="9x16"
        primaryFormat="16x9"
        page={0}
        document={{ ...document_, slides: [slide, other] }}
        settings={document_.settings}
        tokens={BUILTIN_THEMES.netrics_dark.tokens}
        env={env}
        selectedWidgetId={null}
        widgetsWithProblems={new Set()}
        warnings={
          new Map([
            [
              ID(3),
              [
                {
                  format: "9x16" as const,
                  code: "text_cut" as const,
                  severity: "attention" as const,
                  widgetId: ID(21),
                  pages: null,
                  rows: null,
                },
              ],
            ],
          ])
        }
        panelId="stage"
        dispatch={dispatch}
        onPage={noop}
        notifyRemoval={noop}
        onShowElsewhere={elsewhere}
      />,
    ));
    const link = [...document.querySelectorAll("a")].find((anchor) =>
      anchor.textContent?.startsWith("Costs:"),
    )!;
    await click(link);
    // Costs has no 9:16 of its own: the widget in the primary format.
    expect(elsewhere).toHaveBeenCalledWith(ID(3), ID(21));
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("a page asked for another slide is shown only if that slide comes next: any other slide shown first drops it", async () => {
    const costs: StudioSlide = { ...slide, id: ID(3), name: "Costs" };
    const people: StudioSlide = { ...slide, id: ID(4), name: "People" };
    const both = { ...document_, slides: [slide, costs, people] };
    const onPage = vi.fn();
    let showSlide: (next: StudioSlide) => void = noop;
    // The slide shown follows the test, not the dispatch: a selectSlide
    // the reducer refuses (a save running) leaves the stage where it is.
    function Shown() {
      const [current, setCurrent] = useState(slide);
      showSlide = setCurrent;
      return (
        <CustomFormatEditor
          slide={current}
          format="9x16"
          primaryFormat="16x9"
          page={0}
          document={both}
          settings={document_.settings}
          tokens={BUILTIN_THEMES.netrics_dark.tokens}
          env={env}
          selectedWidgetId={null}
          widgetsWithProblems={new Set()}
          warnings={
            new Map([
              [
                ID(3),
                [
                  {
                    format: "9x16" as const,
                    code: "text_cut" as const,
                    severity: "attention" as const,
                    widgetId: ID(15),
                    pages: null,
                    rows: null,
                  },
                ],
              ],
            ])
          }
          panelId="stage"
          dispatch={noop}
          onPage={onPage}
          notifyRemoval={noop}
          onShowElsewhere={noop}
        />
      );
    }
    ({ unmount } = await mountI18n(<Shown />));
    const page = auto.placements.find((entry) => entry.id === ID(15))!.page;
    const link = () =>
      [...document.querySelectorAll("a")].find((anchor) =>
        anchor.textContent?.startsWith("Costs:"),
      )!;
    // Costs shown next: its widget's page is asked for.
    await click(link());
    await act(async () => showSlide(costs));
    await settle();
    expect(onPage).toHaveBeenCalledWith(page);
    // Asked again, but People is shown first (the request for Costs never
    // took): Costs shown later starts on its first page.
    await act(async () => showSlide(slide));
    await settle();
    onPage.mockClear();
    await click(link());
    await act(async () => showSlide(people));
    await settle();
    await act(async () => showSlide(costs));
    await settle();
    expect(onPage).not.toHaveBeenCalled();
  });

  it("Add page adds one and shows it", async () => {
    const dispatch = vi.fn();
    const onPage = vi.fn();
    ({ unmount } = await mountI18n(
      <CustomFormatEditor
        slide={slide}
        format="9x16"
        primaryFormat="16x9"
        page={0}
        document={document_}
        settings={document_.settings}
        tokens={BUILTIN_THEMES.netrics_dark.tokens}
        env={env}
        selectedWidgetId={null}
        widgetsWithProblems={new Set()}
        warnings={new Map()}
        panelId="stage"
        dispatch={dispatch}
        onPage={onPage}
        notifyRemoval={noop}
        onShowElsewhere={noop}
      />,
    ));
    await click(buttonLabelled("Add page")!);
    expect(dispatch).toHaveBeenCalledWith({
      type: "addLayoutPage",
      slideId: ID(2),
      format: "9x16",
    });
    expect(onPage).toHaveBeenCalledWith(2);
  });
});

describe("EditorCanvas on a custom page", () => {
  it("places the page's widgets on the format's grid, with the keyboard help for it", () => {
    const html = renderI18n(
      <EditorCanvas
        slide={slide}
        dashboardName="Overview"
        settings={document_.settings}
        tokens={BUILTIN_THEMES.netrics_dark.tokens}
        env={env}
        selectedWidgetId={null}
        widgetsWithProblems={new Set()}
        dispatch={noop}
        primaryFormat="16x9"
        format="9x16"
        layout={{
          placements: custom.placements.filter(
            (placement) => placement.page === 1,
          ),
          review: new Set(),
        }}
      />,
    );
    // Page 2 holds only the second chart.
    expect(html.match(/<button[^>]* data-widget-id=/g)).toHaveLength(1);
    expect(html).toContain(`data-widget-id="${ID(16)}"`);
    expect(html).toContain("Delete hides it in this format");
    expect(html).toContain("aspect-ratio:1080 / 1920");
  });

  it("shows an empty page", () => {
    const html = renderI18n(
      <EditorCanvas
        slide={slide}
        dashboardName="Overview"
        settings={document_.settings}
        tokens={BUILTIN_THEMES.netrics_dark.tokens}
        env={env}
        selectedWidgetId={null}
        widgetsWithProblems={new Set()}
        dispatch={noop}
        primaryFormat="16x9"
        format="9x16"
        layout={{ placements: [], review: new Set() }}
      />,
    );
    expect(html).toContain("Nothing on this page yet.");
  });

  it("edits a 9:16 primary on its own grid", () => {
    const html = renderI18n(
      <EditorCanvas
        slide={{ ...slide, widgets: [text(11, 0, 12)], layouts: [] }}
        dashboardName="Overview"
        settings={document_.settings}
        tokens={BUILTIN_THEMES.netrics_dark.tokens}
        env={env}
        selectedWidgetId={null}
        widgetsWithProblems={new Set()}
        dispatch={noop}
        primaryFormat="9x16"
        format="9x16"
      />,
    );
    expect(html).toContain('data-format="9x16"');
    expect(html).toContain("row 13");
    expect(html).toContain("Delete removes it");
  });
});
