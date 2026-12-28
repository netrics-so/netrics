// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";
import type { DashboardDataFilter } from "@netrics/domain";

import type { Notice } from "@/lib/notify/notice-queue";
import { studioEn } from "@/messages/studio/en";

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
  type,
  focusOn,
  undoAll,
} from "./test-studio";
import { choose } from "@/test/interact";

/*
 * The Filters tab (spec "The slide inspector", "Filters tab"), in the
 * real Studio with nothing selected:
 * a pinned preparation's history read once however many filters and
 * outputs show it (#1016), Remove filter without a question and with
 * Undo, and a mapping to a source no widget reads any more listed with
 * Remove.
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

const t = studioEn.studio.filtersTab;
const inspectorWords = studioEn.studio.inspector;

const PREPARATION = ID(50);
const SALES = `prepared:${PREPARATION}:sales`;
const RETURNS = `prepared:${PREPARATION}:returns`;

/** A measure widget reading `ref` at preparation version 2. */
function tableWidget(n: number, ref: string): DashboardWidget {
  return {
    type: "measure",
    id: ID(n),
    x: (n % 2) * 6,
    y: 0,
    w: 6,
    h: 3,
    title: null,
    binding: {
      table: { ref, version: 2 },
      values: [{ op: "count" }],
      groupBy: [],
      exclusions: [],
    },
    options: { view: "value", limit: 20 },
  } as unknown as DashboardWidget;
}

function filter(
  id: string,
  name: string,
  mappings: DashboardDataFilter["mappings"],
): DashboardDataFilter {
  return {
    id,
    name,
    type: "string",
    mode: "values",
    mappings,
    defaultValue: null,
  };
}

/** The dashboard: two outputs of one preparation, both pinned at 2. */
function dashboard(filters: DashboardDataFilter[]) {
  return testDashboard(
    [
      {
        id: ID(2),
        widgets: [tableWidget(21, SALES), tableWidget(22, RETURNS)],
      },
    ],
    {
      settings: {
        showHeader: true,
        autoAdvance: true,
        defaultSlideSeconds: 20,
        transition: "fade",
        themeBuiltin: "netrics_dark",
        themeId: null,
        accentColor: null,
        logoImageId: null,
        dataFilters: filters,
      },
    },
  );
}

/** Every request the Studio made, by method and path. */
let requests: string[] = [];

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  notices.length = 0;
  requests = [];
  stubStudioBrowser();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://localhost");
      requests.push(`${init?.method ?? "GET"} ${url.pathname}`);
      if (url.pathname.endsWith(`/preparations/${PREPARATION}/history`))
        return Response.json({
          versions: [
            {
              version: 2,
              createdAt: "2026-10-01T00:00:00.000Z",
              active: true,
              outputs: {
                sales: [
                  {
                    id: "region",
                    name: "Region",
                    type: "string",
                    nullable: false,
                  },
                ],
                returns: [
                  {
                    id: "region",
                    name: "Region",
                    type: "string",
                    nullable: false,
                  },
                ],
              },
            },
          ],
          nextBeforeVersion: null,
        });
      return new Response("{}", { status: 503 });
    }),
  );
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function openFilters() {
  await click(
    byRole("tab", new RegExp(`^${inspectorWords.filters}`), inspector()),
  );
  await settle(50);
}

/** The table fields of every filter section ("Fields in each table"). */
const tableFields = (source: string) =>
  [...inspector().querySelectorAll("fieldset")]
    .filter((group) =>
      group.querySelector("legend")?.textContent?.includes(t.tables),
    )
    .flatMap((group) => allByRole("combobox", source, group));

const historyReads = () =>
  requests.filter((request) => request.includes("/history"));

describe("the Filters tab", () => {
  it("one history request per preparation and version", async () => {
    ({ unmount } = await mountStudio(
      dashboard([
        filter("region", "Region", [
          { table: SALES, fieldId: "region" },
          { table: RETURNS, fieldId: "region" },
        ]),
        filter("channel", "Channel", [{ table: SALES, fieldId: "region" }]),
      ]),
    ));
    await openFilters();
    // Two filters, two outputs of one preparation pinned at version 2:
    // its history is read once (before: once per filter and output).
    expect(historyReads()).toEqual([
      `GET /v1/workspaces/${ID(3)}/data/preparations/${PREPARATION}/history`,
    ]);
    // And the pinned version's fields are what each output offers.
    const fields = tableFields(SALES);
    expect(fields).toHaveLength(2);
    for (const field of fields) expect(field.textContent).toBe("Region");
  });

  it("Remove filter needs no question and notifies with Undo", async () => {
    ({ unmount } = await mountStudio(
      dashboard([
        filter("region", "Region", [{ table: SALES, fieldId: "region" }]),
      ]),
    ));
    await openFilters();
    const section = () =>
      allByRole("group", "Region", inspector()).find((group) =>
        group.querySelector("h3"),
      );
    expect(section()).toBeDefined();
    await click(byRole("button", t.removeFilter, inspector()));
    // Gone at once: no question was asked.
    expect(allByRole("dialog")).toHaveLength(0);
    expect(allByRole("alertdialog")).toHaveLength(0);
    expect(section()).toBeUndefined();
    // The focus does not fall to the page: it is on Add filter.
    expect(document.activeElement).toBe(
      byRole("button", t.addFilter, inspector()),
    );
    expect(notices.map((notice) => notice.title)).toEqual([t.removed]);
    expect(notices[0]!.action?.label).toBe(studioEn.studio.session.undo);
    // Undo brings it back.
    await act(async () => notices[0]!.action!.onAction());
    await settle();
    expect(section()).toBeDefined();
  });

  it("an orphaned mapping is listed with Remove", async () => {
    const gone = `prepared:${ID(60)}:gone`;
    ({ unmount } = await mountStudio(
      dashboard([
        filter("region", "Region", [
          { table: SALES, fieldId: "region" },
          { table: gone, fieldId: "area" },
        ]),
      ]),
    ));
    await openFilters();
    // No widget reads the table any more: no field to choose for it, its
    // mapping named with Remove.
    expect(tableFields(gone)).toHaveLength(0);
    const source = t.unknownSource;
    expect(inspector().textContent).toContain(
      t.orphaned.replace("{source}", source).replace("{field}", "area"),
    );
    await click(
      byRole(
        "button",
        t.orphanedRemove.replace("{source}", source),
        inspector(),
      ),
    );
    expect(inspector().textContent).not.toContain(
      t.orphaned.replace("{source}", source).replace("{field}", "area"),
    );
    // The mapping the widgets use stays.
    expect(tableFields(SALES).map((field) => field.textContent)).toEqual([
      "Region",
    ]);
    // The pressed button went with its row: the focus is on the Label,
    // not on the page.
    expect(document.activeElement).toBe(labelOf("Region"));
    // A removal like the others: its notice offers Undo, which brings
    // the mapping back.
    expect(notices.map((notice) => notice.title)).toEqual([
      t.orphanedRemoved.replace("{source}", source),
    ]);
    expect(notices[0]!.action?.label).toBe(studioEn.studio.session.undo);
    await act(async () => notices[0]!.action!.onAction());
    await settle();
    expect(inspector().textContent).toContain(
      t.orphaned.replace("{source}", source).replace("{field}", "area"),
    );
  });

  it("two orphaned mappings: Remove on the first leaves the focus on the second's Remove", async () => {
    const gone = `prepared:${ID(60)}:gone`;
    const lost = `prepared:${ID(61)}:lost`;
    ({ unmount } = await mountStudio(
      dashboard([
        filter("region", "Region", [
          { table: gone, fieldId: "area" },
          { table: lost, fieldId: "zone" },
        ]),
      ]),
    ));
    await openFilters();
    const removes = () =>
      allByRole(
        "button",
        t.orphanedRemove.replace("{source}", t.unknownSource),
        inspector(),
      );
    expect(removes()).toHaveLength(2);
    await click(removes()[0]!);
    expect(removes()).toHaveLength(1);
    expect(document.activeElement).toBe(removes()[0]);
  });

  it("Undo of Remove filter takes back the removal only, not the edits before it", async () => {
    ({ unmount } = await mountStudio(
      dashboard([
        filter("region", "Region", [{ table: SALES, fieldId: "region" }]),
        filter("channel", "Channel", [{ table: SALES, fieldId: "region" }]),
      ]),
    ));
    await openFilters();
    await type(labelOf("Channel"), "Channels");
    const section = sectionOf("Region")!;
    await click(byRole("button", t.removeFilter, section));
    expect(sectionOf("Region")).toBeUndefined();
    await act(async () => notices[0]!.action!.onAction());
    await settle();
    // The removed filter is back, and the label typed before stays.
    expect(sectionOf("Region")).toBeDefined();
    expect(sectionOf("Channels")).toBeDefined();
    expect(labelOf("Channels").value).toBe("Channels");
  });

  it("an emptied Label is held, as the Dashboard's Name: the draft keeps the name, Save waits", async () => {
    ({ unmount } = await mountStudio(
      dashboard([
        filter("region", "Region", [{ table: SALES, fieldId: "region" }]),
      ]),
    ));
    await openFilters();
    const bar = document.querySelector<HTMLElement>(
      '[data-testid="studio-bar"]',
    )!;
    expect(bar.textContent).toContain(studioEn.studio.bar.saved);
    await type(labelOf("Region"), "");
    // The field shows what was typed, with its error; the section keeps
    // the name the draft has.
    const field = labelOf("Region");
    expect(field.value).toBe("");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(sectionOf("Region")).toBeDefined();
    // Unsaved: the held text counts; Save lists it and sends nothing.
    expect(bar.textContent).toContain(studioEn.studio.bar.unsaved);
    await click(byRole("button", studioEn.studio.bar.keys.save, bar));
    expect(requests.filter((request) => request.startsWith("PUT"))).toEqual([]);
    // A name again: taken, nothing held.
    await type(labelOf("Region"), "Area");
    expect(sectionOf("Area")).toBeDefined();
    expect(labelOf("Area").getAttribute("aria-invalid")).toBeNull();
  });

  it("an emptied Label's issue in the Save banner names it and its link leads back to it from another tab", async () => {
    ({ unmount } = await mountStudio(
      dashboard([
        filter("region", "Region", [{ table: SALES, fieldId: "region" }]),
      ]),
    ));
    await openFilters();
    await type(labelOf("Region"), "");
    // Another tab of the slide: the field is out of sight.
    await click(byRole("tab", inspectorWords.slide, inspector()));
    const bar = document.querySelector<HTMLElement>(
      '[data-testid="studio-bar"]',
    )!;
    await click(byRole("button", studioEn.studio.bar.keys.save, bar));
    await settle(20);
    const words = studioEn.studio.session.unfinished.replace(
      "{label}",
      `${t.label} (Region)`,
    );
    const link = [...document.querySelectorAll<HTMLAnchorElement>("a")].find(
      (entry) => entry.textContent === words,
    );
    expect(link).toBeDefined();
    await click(link!);
    await settle(50);
    expect(document.activeElement).toBe(labelOf("Region"));
  });
});

/** The filter section titled `title`. */
function sectionOf(title: string): HTMLElement | undefined {
  return allByRole("group", title, inspector()).find((group) =>
    group.querySelector("h3"),
  );
}

/** The Label field of the filter section titled `title`. */
function labelOf(title: string): HTMLInputElement {
  return byRole("textbox", t.label, sectionOf(title)!) as HTMLInputElement;
}

describe("one Undo per action in the Filters tab (#1466)", () => {
  it("a label typed joins one step; a mapping, an orphaned mapping removed, a filter added and one removed are one each", async () => {
    const gone = `prepared:${ID(60)}:gone`;
    // A published model: Add filter starts a filter on its dimension.
    const others = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
        String(input).includes("/dashboards/published-models")
          ? Response.json({
              models: [
                {
                  modelId: ID(70),
                  modelName: "Sales",
                  measures: [{ id: "n", name: "N" }],
                  dimensions: [{ id: "team", name: "Team", type: "string" }],
                },
              ],
            })
          : others(input, init),
      ),
    );
    ({ unmount } = await mountStudio(
      dashboard([
        filter("region", "Region", [
          { table: SALES, fieldId: "region" },
          { table: gone, fieldId: "area" },
        ]),
        filter("channel", "Channel", []),
      ]),
    ));
    await openFilters();
    await focusOn(labelOf("Channel"));
    await type(labelOf("Channel"), "Channels");
    await type(labelOf("Channels"), "Channels!");
    // One mapping: the Channel filter on the sales output's Region.
    await choose(
      allByRole("combobox", SALES, sectionOf("Channels!"))[0]!,
      "Region",
    );
    await click(
      byRole(
        "button",
        t.orphanedRemove.replace("{source}", t.unknownSource),
        inspector(),
      ),
    );
    await click(byRole("button", t.addFilter, inspector()));
    expect(allByRole("button", t.removeFilter, inspector())).toHaveLength(3);
    await click(byRole("button", t.removeFilter, sectionOf("Region")!));
    expect(await undoAll()).toBe(5);
  });
});

describe("a range's ends in the Filters tab (#1466)", () => {
  it("a date picked twice is two steps; a number typed is one", async () => {
    const range = (
      id: string,
      name: string,
      type: "date" | "integer",
    ): DashboardDataFilter => ({
      ...filter(id, name, []),
      type,
      mode: "range",
    });
    ({ unmount } = await mountStudio(
      dashboard([
        range("day", "Day", "date"),
        range("score", "Score", "integer"),
      ]),
    ));
    await openFilters();
    const from = (title: string) =>
      allByRole("textbox", "From", sectionOf(title)!)[0] ??
      sectionOf(title)!.querySelector<HTMLInputElement>('input[type="date"]')!;
    // The browser's date picker: each date chosen is a choice.
    const day =
      sectionOf("Day")!.querySelector<HTMLInputElement>('input[type="date"]')!;
    await focusOn(day);
    await type(day, "2026-01-01");
    await type(day, "2026-02-01");
    expect(await undoAll()).toBe(2);
    // A number typed digit by digit joins.
    const score = from("Score");
    await focusOn(score);
    await type(score, "1");
    await type(score, "12");
    expect(await undoAll()).toBe(1);
  });
});
