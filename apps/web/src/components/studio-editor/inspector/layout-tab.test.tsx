// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";
import { commonEn } from "@/messages/common/en";
import type { StudioAction, StudioSlide } from "@/lib/studio-document";
import { studioEn } from "@/messages/studio/en";

import { LayoutTab } from "./layout-tab";
import { autoAsCustom, toSlideLayout } from "@/lib/studio-layouts";

import { choose } from "@/test/interact";

import {
  ID,
  allByRole,
  byRole,
  click,
  testDashboard,
  textWidget,
  type,
  focusOn,
  inspector,
  mountDraft,
  mountStudio,
  settle,
  stubStudioBrowser,
} from "./test-studio";

/*
 * The widget's Layout tab (spec "Layout tab"): each number one
 * `placeWidget`, refused in the field when it
 * would overlap, and the fit check as a line with its icon.
 */

const api = vi.hoisted(() => ({ saveDashboard: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...api,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const t = studioEn.studio.inspector;

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  api.saveDashboard.mockReset();
});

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

async function render(
  widget: DashboardWidget,
  others: DashboardWidget[] = [],
  extra: Partial<Parameters<typeof LayoutTab>[0]> = {},
) {
  const actions: StudioAction[] = [];
  ({ unmount } = await mountI18n(
    <LayoutTab
      widget={widget}
      slide={slide([widget, ...others])}
      primaryFormat="16x9"
      customFormat={null}
      dispatch={(action) => actions.push(action)}
      label="Downloads"
      fontScale={1}
      showHeader
      {...extra}
    />,
  ));
  return actions;
}

describe("the Layout tab", () => {
  it('a column that would overlap shows "Another widget is there." and dispatches nothing', async () => {
    const actions = await render(textWidget(11), [textWidget(12, { x: 4 })]);
    const column = byRole("spinbutton", t.column);
    expect((column as HTMLInputElement).value).toBe("1");
    await type(column, "3");
    expect(actions).toEqual([]);
    expect(document.body.textContent).toContain(t.overlap);
    expect(column.getAttribute("aria-invalid")).toBe("true");
    // The refused number stays in the field, as typed.
    expect((column as HTMLInputElement).value).toBe("3");
    // A free place: one placeWidget, the error gone.
    await type(column, "9");
    expect(actions).toEqual([
      {
        type: "placeWidget",
        widgetId: ID(11),
        placement: { x: 8, y: 0, w: 4, h: 2 },
        // Typed: its keystrokes join one undo step (#1466).
        step: "typing",
      },
    ]);
    expect(document.body.textContent).not.toContain(t.overlap);
  });

  it("each size change is one placeWidget, in the custom format edited", async () => {
    const actions = await render(textWidget(11));
    await type(byRole("spinbutton", t.width), "6");
    await type(byRole("spinbutton", t.height), "3");
    expect(actions).toEqual([
      {
        type: "placeWidget",
        widgetId: ID(11),
        placement: { x: 0, y: 0, w: 6, h: 2 },
        // Typed: its keystrokes join one undo step (#1466).
        step: "typing",
      },
      {
        type: "placeWidget",
        widgetId: ID(11),
        placement: { x: 0, y: 0, w: 4, h: 3 },
        // Typed: its keystrokes join one undo step (#1466).
        step: "typing",
      },
    ]);
  });

  it("the fit check line for fits, cut and partial", async () => {
    const metric = {
      type: "metric",
      id: ID(11),
      x: 0,
      y: 0,
      w: 4,
      h: 3,
      title: null,
      connectionId: ID(9),
      metricKey: "downloads",
      aggregation: "sum",
      period: "last_30_days",
      dimensions: {},
      displayCurrency: null,
      resourceName: null,
      allResourcesName: "All apps",
      options: { showSparkline: true, showChange: false },
    } as DashboardWidget;
    await render(metric);
    // Fits: a quiet line, not announced.
    expect(document.body.textContent).toMatch(/Label fits at 1080p/);
    expect(allByRole("status")).toHaveLength(0);
    await unmount?.();
    // Cut: announced, with the canvas's hint.
    await render(metric, [], {
      unreadable: {
        kind: "label",
        slideId: ID(2),
        widgetId: ID(11),
        label: "Downloads",
        fit: { fits: false, titleLines: 3, resourceLines: 1 },
        fitsAtWidth: 6,
        hint: "Make it 6 cells wide.",
      },
    });
    expect(byRole("status").textContent).toBe("Make it 6 cells wide.");
    await unmount?.();
    // Partial: a countdown whose moment has passed, said as information.
    await render({
      type: "countdown",
      id: ID(12),
      x: 0,
      y: 0,
      w: 4,
      h: 2,
      title: null,
      options: {
        target: "2001-01-01T00:00",
        timeZone: null,
        showTarget: true,
        doneText: null,
      },
    } as DashboardWidget);
    expect(byRole("status").textContent).toBe(
      studioEn.studio.fit.countdownPassed,
    );
  });

  it('"Hide in this format" is a removal: one setWidgetHidden and the notice with Undo', async () => {
    const widget = textWidget(11);
    const custom = toSlideLayout(
      "9x16",
      autoAsCustom({ widgets: [widget] }, "16x9", "9x16"),
    );
    const notices: string[] = [];
    const actions: StudioAction[] = [];
    ({ unmount } = await mountI18n(
      <LayoutTab
        widget={widget}
        slide={{ ...slide([widget]), layouts: [custom] }}
        primaryFormat="16x9"
        customFormat="9x16"
        dispatch={(action) => actions.push(action)}
        removed={({ text }) => notices.push(text)}
        label="Hello"
        fontScale={1}
        showHeader
      />,
    ));
    await click(byRole("switch", t.hideInFormat));
    expect(actions).toEqual([
      {
        type: "setWidgetHidden",
        widgetId: ID(11),
        format: "9x16",
        hidden: true,
      },
    ]);
    expect(notices).toEqual([t.widgetHidden.replace("{ratio}", "9:16")]);
  });

  it('"Looks good" goes once pressed: the focus moves to "Hide in this format"', async () => {
    const widget = textWidget(11);
    const auto = autoAsCustom({ widgets: [widget] }, "16x9", "9x16");
    const custom = toSlideLayout("9x16", {
      ...auto,
      placements: auto.placements.map((placement) => ({
        ...placement,
        autoPlaced: true,
      })),
    });
    const actions: StudioAction[] = [];
    ({ unmount } = await mountI18n(
      <LayoutTab
        widget={widget}
        slide={{ ...slide([widget]), layouts: [custom] }}
        primaryFormat="16x9"
        customFormat="9x16"
        dispatch={(action) => actions.push(action)}
        label="Hello"
        fontScale={1}
        showHeader
      />,
    ));
    await click(byRole("button", t.looksGood));
    expect(actions).toEqual([
      {
        type: "confirmPlacement",
        slideId: ID(2),
        format: "9x16",
        widgetId: ID(11),
      },
    ]);
    expect(document.activeElement).toBe(byRole("switch", t.hideInFormat));
  });
});

describe("the Layout tab in a custom format", () => {
  /** 9:16 by hand on two pages, the widget flagged as placed for it. */
  function flaggedLayout(widget: DashboardWidget) {
    const auto = autoAsCustom({ widgets: [widget] }, "16x9", "9x16");
    return toSlideLayout("9x16", {
      ...auto,
      pages: 2,
      placements: auto.placements.map((placement) => ({
        ...placement,
        autoPlaced: true,
      })),
    });
  }

  it("the page Select moves the widget to the page chosen and shows that page", async () => {
    const widget = textWidget(11);
    const actions: StudioAction[] = [];
    const shown: number[] = [];
    ({ unmount } = await mountI18n(
      <LayoutTab
        widget={widget}
        slide={{ ...slide([widget]), layouts: [flaggedLayout(widget)] }}
        primaryFormat="16x9"
        customFormat="9x16"
        dispatch={(action) => actions.push(action)}
        onPage={(page) => shown.push(page)}
        label="Hello"
        fontScale={1}
        showHeader
      />,
    ));
    const page = byRole("combobox", t.page);
    expect(page.textContent).toContain(
      t.pageOption.replace("{page}", "1").replace("{pages}", "2"),
    );
    await choose(page, /^Page 2/);
    expect(actions).toEqual([
      {
        type: "moveWidgetToPage",
        widgetId: ID(11),
        format: "9x16",
        page: 1,
      },
    ]);
    expect(shown).toEqual([1]);
  });

  it("no page Select on one page, nor for a widget hidden in the format", async () => {
    const widget = textWidget(11);
    const one = toSlideLayout(
      "9x16",
      autoAsCustom({ widgets: [widget] }, "16x9", "9x16"),
    );
    ({ unmount } = await mountI18n(
      <LayoutTab
        widget={widget}
        slide={{ ...slide([widget]), layouts: [one] }}
        primaryFormat="16x9"
        customFormat="9x16"
        dispatch={() => undefined}
        label="Hello"
        fontScale={1}
        showHeader
      />,
    ));
    expect(allByRole("combobox", t.page)).toHaveLength(0);
    await unmount!();
    const two = flaggedLayout(widget);
    ({ unmount } = await mountI18n(
      <LayoutTab
        widget={widget}
        slide={{
          ...slide([widget]),
          layouts: [
            {
              ...two,
              placements: two.placements.map((placement) => ({
                ...placement,
                hidden: true,
              })),
            },
          ],
        }}
        primaryFormat="16x9"
        customFormat="9x16"
        dispatch={() => undefined}
        label="Hello"
        fontScale={1}
        showHeader
      />,
    ));
    expect(allByRole("combobox", t.page)).toHaveLength(0);
  });

  it("Looks good confirms the placement in the draft: the flag and the button go", async () => {
    const widget = textWidget(11);
    const draft = await mountDraft(
      testDashboard([
        { id: ID(2), widgets: [widget], layouts: [flaggedLayout(widget)] },
      ]),
      (state, dispatch) => {
        const shown = state.draft.slides[0]!;
        return (
          <LayoutTab
            widget={shown.widgets[0]!}
            slide={shown}
            primaryFormat="16x9"
            customFormat="9x16"
            dispatch={dispatch}
            label="Hello"
            fontScale={1}
            showHeader
          />
        );
      },
    );
    unmount = draft.unmount;
    const flagged = () =>
      draft
        .state()
        .draft.slides[0]!.layouts!.find((layout) => layout.format === "9x16")!
        .placements.find((placement) => placement.widgetId === ID(11))!
        .autoPlaced;
    expect(flagged()).toBe(true);
    await click(byRole("button", t.looksGood));
    expect(flagged()).toBe(false);
    expect(allByRole("button", t.looksGood)).toHaveLength(0);
    expect(document.activeElement).toBe(byRole("switch", t.hideInFormat));
  });
});

describe("one Undo per action in the Layout tab (#1466)", () => {
  it("Looks good, a page move and Hide are one each; a size typed joins one", async () => {
    const widget = textWidget(11);
    const auto = autoAsCustom({ widgets: [widget] }, "16x9", "9x16");
    const custom = toSlideLayout("9x16", {
      ...auto,
      pages: 2,
      placements: auto.placements.map((placement) => ({
        ...placement,
        autoPlaced: true,
      })),
    });
    const draft = await mountDraft(
      testDashboard([{ id: ID(2), widgets: [widget], layouts: [custom] }]),
      (state, dispatch) => {
        const shown = state.draft.slides[0]!;
        return (
          <LayoutTab
            widget={shown.widgets[0]!}
            slide={shown}
            primaryFormat="16x9"
            customFormat="9x16"
            dispatch={dispatch}
            label="Hello"
            fontScale={1}
            showHeader
          />
        );
      },
    );
    unmount = draft.unmount;
    await click(byRole("button", t.looksGood));
    await choose(byRole("combobox", t.page), /^Page 2/);
    const height = byRole("spinbutton", t.height);
    await focusOn(height);
    await type(height, "3");
    await type(height, "4");
    await click(byRole("switch", t.hideInFormat));
    expect(draft.steps()).toBe(4);
  });
});

describe("a held Layout number in the Studio", () => {
  it("that becomes free when the widget in its way moves holds Save up no longer", async () => {
    stubStudioBrowser();
    const board = testDashboard([
      { id: ID(5), widgets: [textWidget(10), textWidget(11, { x: 4 })] },
    ]);
    api.saveDashboard.mockImplementation(async () => ({
      dashboard: { ...board, version: 2 },
    }));
    ({ unmount } = await mountStudio(board));
    await settle();
    // The first widget's Column 3 would overlap the second: held, refused.
    await click(byRole("button", /^Text, column 1, row 1/));
    await click(byRole("tab", t.layout, inspector()));
    const column = () => byRole("spinbutton", t.column, inspector());
    await type(column(), "3");
    expect(document.body.textContent).toContain(t.overlap);
    // The second widget moves away (its own Column 9): column 3 is free.
    await click(byRole("button", /^Text, column 5, row 1/));
    await type(column(), "9");
    (document.activeElement as HTMLElement | null)?.blur();
    await settle();
    // Save goes out, with the first widget where it was: the held number
    // went with its refusal (taking it is the person's own step).
    await click(
      byRole(
        "button",
        commonEn.common.save,
        byRole("toolbar", studioEn.studio.bar.label),
      ),
    );
    expect(api.saveDashboard).toHaveBeenCalledOnce();
    const sent = api.saveDashboard.mock.calls[0]![2] as {
      slides: { widgets: { id: string; x: number }[] }[];
    };
    expect(
      sent.slides[0]!.widgets.map((widget) => [widget.id, widget.x]),
    ).toEqual([
      [ID(10), 0],
      [ID(11), 8],
    ]);
    // Back on the first widget: its Column shows where it is, no error.
    await click(byRole("button", /^Text, column 1, row 1/));
    expect((column() as HTMLInputElement).value).toBe("1");
    expect(document.body.textContent).not.toContain(t.overlap);
  });

  it("still refused stays held: Save names it", async () => {
    stubStudioBrowser();
    const board = testDashboard([
      { id: ID(5), widgets: [textWidget(10), textWidget(11, { x: 4 })] },
    ]);
    ({ unmount } = await mountStudio(board));
    await settle();
    await click(byRole("button", /^Text, column 1, row 1/));
    await click(byRole("tab", t.layout, inspector()));
    const column = () => byRole("spinbutton", t.column, inspector());
    await type(column(), "3");
    // The second widget moves, but not out of the way (Row 2).
    await click(byRole("button", /^Text, column 5, row 1/));
    await type(byRole("spinbutton", t.row, inspector()), "2");
    (document.activeElement as HTMLElement | null)?.blur();
    await settle();
    await click(
      byRole(
        "button",
        commonEn.common.save,
        byRole("toolbar", studioEn.studio.bar.label),
      ),
    );
    expect(api.saveDashboard).not.toHaveBeenCalled();
  });
});
