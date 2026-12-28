// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";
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
  mountDraft,
} from "./test-studio";

/*
 * The widget's Layout tab (spec "Layout tab"; web UI redesign, stage 5,
 * Task 13): each number one `placeWidget`, refused in the field when it
 * would overlap, and the fit check as a line with its icon.
 */

const t = studioEn.studio.inspector;

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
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

  it('"Hide in this format" is a removal: one setWidgetHidden and the notice with Undo (fix round 1)', async () => {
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

  it('"Looks good" goes once pressed: the focus moves to "Hide in this format" (final review B-I4)', async () => {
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
