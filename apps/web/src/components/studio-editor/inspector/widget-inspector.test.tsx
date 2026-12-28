// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget, WorkspaceMetric } from "@netrics/contracts";

import { webTranslator } from "@/lib/i18n/catalogs";
import type { Notice } from "@/lib/notify/notice-queue";
import { autoAsCustom, toSlideLayout } from "@/lib/studio-layouts";
import { studioEn } from "@/messages/studio/en";
import { accessibleDescription } from "@/test/roles";

import { widgetTargetId } from "../shared/studio-targets";
import {
  ID,
  allByRole,
  byRole,
  click,
  inspector,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  testLoad,
  textWidget,
  type,
} from "./test-studio";
import { measureWidget } from "./fields/measure-fixtures";
import { positionLine } from "./widget-inspector";

/*
 * The widget inspector (spec "The widget inspector"; web UI redesign,
 * stage 5), in the real Studio: its head, the Title with "Shown
 * as …" and the fit warning, the widget's problems, the custom format's
 * note, Done's refusal while a text is unfinished, and Delete without a
 * question.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const notices = vi.hoisted(() => [] as Notice[]);
vi.mock("@/lib/notify/notify-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => (notice: Notice) => {
    notices.push(notice);
    return { dismiss() {}, update() {} };
  },
}));

const t = studioEn.studio.inspector;
const layoutMarked = `${t.layout}${t.tabProblem}`;
const panelT = studioEn.studio.widgetPanel;

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  notices.length = 0;
  stubStudioBrowser();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const downloads = {
  connectionId: ID(9),
  connectionName: "App Store",
  key: "downloads",
  name: "Downloads",
  description: "",
  kind: "counter",
  unit: "count",
  granularity: "day",
  dimensions: ["resource", "territory"],
  aggregations: ["sum"],
  better: "higher",
  role: "primary",
} as WorkspaceMetric;

const metricWidget = (place: Partial<DashboardWidget> = {}) =>
  ({
    type: "metric",
    id: ID(11),
    x: 4,
    y: 1,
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
    ...place,
  }) as DashboardWidget;

/** Mounts the Studio on one slide with `widgets` and selects the first. */
async function select(widgets: DashboardWidget[], layouts = false) {
  const dashboard = testDashboard([
    {
      id: ID(2),
      widgets,
      ...(layouts
        ? {
            layouts: [
              toSlideLayout("9x16", autoAsCustom({ widgets }, "16x9", "9x16")),
            ],
          }
        : {}),
    },
  ]);
  ({ unmount } = await mountStudio(
    dashboard,
    testLoad({
      metrics: [downloads],
      connections: { [ID(9)]: { name: "App Store", connectorId: "appstore" } },
    } as never),
  ));
  await click(document.getElementById(widgetTargetId(widgets[0]!.id))!);
}

describe("the widget inspector", () => {
  it('Title shows "Shown as …" and the fit warning as a status line', async () => {
    await select([
      metricWidget({
        w: 3,
        title:
          "Downloads of every app in every territory over the whole period, combined",
      }),
    ]);
    const title = byRole("textbox", panelT.titleOptional, inspector());
    const described = (title.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent)
      .join(" ");
    expect(described).toContain("Shown as Downloads of every app");
    const status = allByRole("status", undefined, inspector()).find((entry) =>
      entry.textContent?.includes("would be cut"),
    );
    expect(status).toBeDefined();
    // A short title fits: no warning.
    await type(title, "Downloads");
    expect(
      allByRole("status", undefined, inspector()).some((entry) =>
        entry.textContent?.includes("would be cut"),
      ),
    ).toBe(false);
  });

  it('the head\'s description is the position line ("Column 5, row 2 · 4 × 3", and the page in a custom format)', async () => {
    await select([metricWidget()]);
    expect(byRole("heading", "Metric", inspector()).textContent).toBe("Metric");
    const group = inspector().querySelector('[role="group"]')!;
    const description = document.getElementById(
      group.getAttribute("aria-describedby")!,
    );
    expect(description?.textContent).toBe("Column 5, row 2 · 4 × 3");
    const en = webTranslator("en", "studio.inspector");
    const inFormat = {
      x: 2,
      y: 5,
      w: 6,
      h: 4,
      page: 1,
      pages: 3,
      hidden: false,
      ratio: "9:16",
    };
    const place = { x: 0, y: 0, w: 4, h: 3 };
    expect(positionLine(place, inFormat, en)).toBe(
      "Column 3, row 6 · 6 × 4 · page 2 of 3 in 9:16",
    );
    expect(positionLine(place, { ...inFormat, pages: 1 }, en)).toBe(
      "Column 3, row 6 · 6 × 4 in 9:16",
    );
    expect(positionLine(place, { ...inFormat, hidden: true }, en)).toBe(
      "Hidden in 9:16",
    );
    expect(
      positionLine(place, inFormat, webTranslator("de", "studio.inspector")),
    ).toBe("Spalte 3, Zeile 6 · 6 × 4 · Seite 2 von 3 in 9:16");
  });

  it("the widget's problems are listed under the head", async () => {
    await select([
      textWidget(11, { text: " " } as never),
      textWidget(12, { y: 4 }),
    ]);
    const problems = byRole("list", undefined, inspector());
    expect(problems.textContent).toContain(
      studioEn.studio.document.problems.textEmpty,
    );
    // Its problems only: the other widget has none, and it lists none.
    await click(document.getElementById(widgetTargetId(ID(12)))!);
    expect(allByRole("list", undefined, inspector())).toHaveLength(0);
  });

  it('in a custom format the note "Content changes apply in every format." shows', async () => {
    await select([textWidget(11)], true);
    expect(inspector().textContent).not.toContain(t.contentEverywhere);
    const nine = allByRole("tab", /^9:16|9:16/).find((tab) =>
      tab.textContent?.includes("9:16"),
    )!;
    await click(nine);
    await click(document.getElementById(widgetTargetId(ID(11)))!);
    expect(inspector().textContent).toContain(t.contentEverywhere);
  });

  it("Done refuses while the widget holds an unfinished text, shows its tab and focuses the field", async () => {
    await select([textWidget(11)]);
    await click(byRole("tab", t.layout, inspector()));
    const column = byRole("spinbutton", t.column, inspector());
    await type(column, "0");
    // The tab holding it is marked ("Layout, needs attention").
    expect(byRole("tab", layoutMarked, inspector())).toBeDefined();
    await click(byRole("tab", t.content, inspector()));
    expect(
      byRole("tab", layoutMarked, inspector()).getAttribute("aria-selected"),
    ).toBe("false");
    await click(byRole("button", "Done", inspector()));
    await settle();
    // Still selected, on the Layout tab, the field focused with its text.
    expect(
      byRole("tab", layoutMarked, inspector()).getAttribute("aria-selected"),
    ).toBe("true");
    expect(document.activeElement).toBe(
      byRole("spinbutton", t.column, inspector()),
    );
    expect((document.activeElement as HTMLInputElement).value).toBe("0");
    // A finished number: Done deselects.
    await type(byRole("spinbutton", t.column, inspector()), "2");
    await click(byRole("button", "Done", inspector()));
    expect(allByRole("tab", t.layout, inspector())).toHaveLength(0);
  });

  it("Delete removes the widget without a question, notifies with Undo and focuses the canvas group", async () => {
    await select([textWidget(11), textWidget(12, { y: 4 })]);
    const remove = byRole("button", t.deleteWidget, inspector());
    // Destructive: the ghost button in the danger tone.
    expect(remove.getAttribute("data-tone")).toBe("danger");
    await click(remove);
    expect(document.getElementById(widgetTargetId(ID(11)))).toBeNull();
    expect(
      document.querySelector('[role="alertdialog"], [role="dialog"]'),
    ).toBeNull();
    expect(notices.map((notice) => notice.title)).toEqual([t.widgetDeleted]);
    expect(notices[0]!.action?.label).toBe(studioEn.studio.session.undo);
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      studioEn.studio.canvas.label,
    );
    // Undo brings it back.
    await (async () => notices[0]!.action!.onAction())();
    await settle();
    expect(document.getElementById(widgetTargetId(ID(11)))).not.toBeNull();
  });

  it("the lists banner's Try again that mends the reads goes with its banner and leaves the focus on the Studio's heading, not the page", async () => {
    // Every read fails at first (stubStudioBrowser): the lists banner.
    await select([textWidget(11)]);
    const words = studioEn.studio.banner;
    const banner = () =>
      [...document.querySelectorAll<HTMLElement>('[role="status"]')].find(
        (entry) => entry.textContent?.includes(words.listsTitle),
      ) ?? null;
    expect(banner()).not.toBeNull();
    // The reads answer now.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes("/data/sources")
          ? Response.json({ sources: [] })
          : String(input).includes("/published-models")
            ? Response.json({ models: [] })
            : new Response("{}", { status: 503 }),
      ),
    );
    const retry = byRole("button", words.tryAgain, banner()!);
    await act(async () => retry.focus());
    await click(retry);
    await settle(50);
    expect(banner()).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement?.tagName).toMatch(/^H[1-3]$/);
  });

  it("a measure widget's Source says the published models could not be loaded, with its named retry", async () => {
    // The Studio's reads all fail here (stubStudioBrowser): the models and
    // the tables, said together by the Source picker (#1470).
    await select([measureWidget("value", ["revenue"])]);
    const lists = studioEn.studio.lists;
    const source = byRole(
      "combobox",
      studioEn.studio.fields.measure.source,
      inspector(),
    );
    expect(accessibleDescription(source)).toContain(lists.sources.failed);
    expect(source.textContent).toContain(lists.notLoaded);
    await click(source);
    expect(
      byRole("button", "Try again: published models and tables"),
    ).toBeDefined();
  });

  it("a measure widget's Source says when the published models alone failed, and its retry reads them again", async () => {
    // The tables read; the published models do not.
    const reads: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        reads.push(String(input));
        return String(input).includes("/data/sources")
          ? new Response(JSON.stringify({ sources: [] }), {
              status: 200,
              headers: { "content-type": "application/json" },
            })
          : new Response("{}", { status: 503 });
      }),
    );
    await select([measureWidget("value", ["revenue"])]);
    const lists = studioEn.studio.lists;
    const source = byRole(
      "combobox",
      studioEn.studio.fields.measure.source,
      inspector(),
    );
    expect(accessibleDescription(source)).toContain(lists.models.failed);
    expect(accessibleDescription(source)).not.toContain(lists.tables.failed);
    const models = () =>
      reads.filter((url) => url.includes("/published-models")).length;
    const before = models();
    await click(source);
    await click(byRole("button", "Try again: published models"));
    await settle(20);
    expect(models()).toBeGreaterThan(before);
  });

  it("Delete widget from the head's menu: the notice with Undo, the focus on the canvas group (#1460)", async () => {
    await select([textWidget(11), textWidget(12, { y: 4 })]);
    await click(byRole("button", t.widgetMenu, inspector()));
    await settle(50);
    await click(byRole("menuitem", t.deleteWidget));
    await settle(100);
    expect(document.getElementById(widgetTargetId(ID(11)))).toBeNull();
    expect(notices.map((notice) => notice.title)).toEqual([t.widgetDeleted]);
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      studioEn.studio.canvas.label,
    );
  });

  it("Delete widget from the head's menu opened as WebKit and Firefox on macOS press it (no focus on the pressed button): the focus on the canvas group", async () => {
    await select([textWidget(11), textWidget(12, { y: 4 })]);
    // Those engines fire the press's events but leave the focus where it
    // was: the menu's trigger is not focused, so the menu has no opener.
    const press = async (element: HTMLElement) => {
      await act(async () => {
        for (const type of ["pointerdown", "mousedown"])
          element.dispatchEvent(
            new (type === "pointerdown" ? PointerEvent : MouseEvent)(type, {
              bubbles: true,
              cancelable: true,
              button: 0,
            }),
          );
        for (const type of ["pointerup", "mouseup", "click"])
          element.dispatchEvent(
            new (type === "pointerup" ? PointerEvent : MouseEvent)(type, {
              bubbles: true,
              cancelable: true,
              button: 0,
            }),
          );
      });
      await settle(50);
    };
    (document.activeElement as HTMLElement | null)?.blur();
    const trigger = byRole("button", t.widgetMenu, inspector());
    await press(trigger);
    expect(document.activeElement).not.toBe(trigger);
    await press(byRole("menuitem", t.deleteWidget));
    await settle(100);
    expect(document.getElementById(widgetTargetId(ID(11)))).toBeNull();
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      studioEn.studio.canvas.label,
    );
  });

  it("Delete on the canvas gives the same notice with Undo as the inspector's Delete", async () => {
    await select([textWidget(11), textWidget(12, { y: 4 })]);
    const button = document.getElementById(widgetTargetId(ID(11)))!;
    button.focus();
    await act(async () => {
      button.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Delete",
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await settle(20);
    expect(document.getElementById(widgetTargetId(ID(11)))).toBeNull();
    expect(notices.map((notice) => notice.title)).toEqual([t.widgetDeleted]);
    expect(notices[0]!.action?.label).toBe(studioEn.studio.session.undo);
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      studioEn.studio.canvas.label,
    );
    await (async () => notices[0]!.action!.onAction())();
    await settle();
    expect(document.getElementById(widgetTargetId(ID(11)))).not.toBeNull();
  });

  it("Backspace on a custom format's canvas hides the widget there, with its notice and Undo", async () => {
    await select([textWidget(11), textWidget(12, { x: 6 })], true);
    const nine = allByRole("tab").find((entry) =>
      entry.textContent?.includes("9:16"),
    )!;
    await click(nine);
    const button = document.getElementById(widgetTargetId(ID(11)))!;
    button.focus();
    await act(async () => {
      button.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Backspace",
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await settle(20);
    expect(document.getElementById(widgetTargetId(ID(11)))).toBeNull();
    expect(notices.map((notice) => notice.title)).toEqual([
      webTranslator("en", "studio.inspector")("widgetHidden", {
        ratio: "9:16",
      }),
    ]);
    expect(notices[0]!.action?.label).toBe(studioEn.studio.session.undo);
  });

  it("a held Layout number of a custom format is dropped when the stage leaves that format", async () => {
    await select([textWidget(11), textWidget(12, { x: 6 })], true);
    const tab = (ratio: string) =>
      allByRole("tab").find((entry) => entry.textContent?.includes(ratio))!;
    await click(tab("9:16"));
    await click(document.getElementById(widgetTargetId(ID(11)))!);
    await click(byRole("tab", t.layout, inspector()));
    const bar = document.querySelector<HTMLElement>(
      '[data-testid="studio-bar"]',
    )!;
    expect(bar.textContent).toContain(studioEn.studio.bar.saved);
    // An empty Column: held, so the Studio counts it unsaved.
    await type(byRole("spinbutton", t.column, inspector()), "");
    expect(bar.textContent).toContain(studioEn.studio.bar.unsaved);
    // The primary format: that field is not there, nor its text.
    await click(tab("16:9"));
    expect(bar.textContent).toContain(studioEn.studio.bar.saved);
    expect(bar.textContent).not.toContain(studioEn.studio.bar.unsaved);
  });

  it("leaving a format with held Layout numbers says that they went (a problem's link to the canvas leaves it the same way)", async () => {
    await select([textWidget(11), textWidget(12, { x: 6 })], true);
    const tab = (ratio: string) =>
      allByRole("tab").find((entry) => entry.textContent?.includes(ratio))!;
    await click(tab("9:16"));
    await click(document.getElementById(widgetTargetId(ID(11)))!);
    await click(byRole("tab", t.layout, inspector()));
    await type(byRole("spinbutton", t.column, inspector()), "");
    notices.length = 0;
    await click(tab("16:9"));
    expect(notices.map((notice) => notice.title)).toEqual([
      webTranslator("en", "studio.inspector")("layoutTextsDropped", {
        count: 1,
      }),
    ]);
    // Leaving a format with nothing held says nothing.
    notices.length = 0;
    await click(tab("9:16"));
    await click(tab("16:9"));
    expect(notices).toEqual([]);
  });

  it("a refused Layout number keeps its error across a reselection", async () => {
    await select([textWidget(11), textWidget(12, { x: 4 })]);
    await click(byRole("tab", t.layout, inspector()));
    await type(byRole("spinbutton", t.column, inspector()), "3");
    expect(inspector().textContent).toContain(t.overlap);
    await click(document.getElementById(widgetTargetId(ID(12)))!);
    await click(document.getElementById(widgetTargetId(ID(11)))!);
    const column = byRole("spinbutton", /^Column/, inspector());
    expect((column as HTMLInputElement).value).toBe("3");
    expect(column.getAttribute("aria-invalid")).toBe("true");
    expect(inspector().textContent).toContain(t.overlap);
  });
});
