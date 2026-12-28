// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget, WorkspaceImage } from "@netrics/contracts";
import type { DashboardDataFilter } from "@netrics/domain";

import { studioEn } from "@/messages/studio/en";
import { click as pressOnly } from "@/test/interact";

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
  type,
  focusOn,
  undoAll,
} from "./test-studio";

/*
 * The Slide tab (spec "The slide inspector", "Slide tab"), in the real
 * Studio with nothing selected:
 * the duration's limits and default, the background's dim, the logo's two
 * kinds and the scope per shared filter, its values read at the versions
 * the draft pins.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const t = studioEn.studio.slideTab;
const images = studioEn.studio.images;

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => stubStudioBrowser());
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const PHOTO = {
  id: ID(51),
  name: "Office.jpg",
  contentType: "image/jpeg",
  width: 1920,
  height: 1080,
  bytes: 1000,
  createdAt: "2026-10-01T00:00:00.000Z",
} as WorkspaceImage;

/** The slide's head description ("1 of 1 · 20 s"). */
const description = () => {
  const group = inspector().querySelector('[role="group"]')!;
  return document.getElementById(group.getAttribute("aria-describedby")!)
    ?.textContent;
};

describe("the Slide tab", () => {
  it("duration 5 to 3,600 with the dashboard's default as placeholder", async () => {
    ({ unmount } = await mountStudio(testDashboard([{ id: ID(2) }])));
    const duration = byRole("spinbutton", t.duration, inspector());
    expect(duration.getAttribute("aria-valuemin")).toBe("5");
    expect(duration.getAttribute("aria-valuemax")).toBe("3600");
    expect(duration.getAttribute("placeholder")).toBe("20");
    expect((duration as HTMLInputElement).value).toBe("");
    expect(description()).toBe("1 of 1 · 20 s");
    // Below the limit: taken as today, marked, and the slide's problem
    // says why (Save refuses it).
    await type(duration, "3");
    expect(description()).toBe("1 of 1 · 3 s");
    expect(duration.getAttribute("aria-invalid")).toBe("true");
    // The Slide tab carries the mark of its own problem.
    expect(
      byRole(
        "tab",
        `${studioEn.studio.inspector.slide}${studioEn.studio.inspector.tabProblem}`,
        inspector(),
      ),
    ).toBeDefined();
    // No number at all: held as typed, not taken.
    await type(duration, "3,");
    expect((duration as HTMLInputElement).value).toBe("3,");
    expect(description()).toBe("1 of 1 · 3 s");
    await type(duration, "45");
    expect(description()).toBe("1 of 1 · 45 s");
    // Emptied: the dashboard's default again.
    await type(duration, "");
    expect(description()).toBe("1 of 1 · 20 s");
  });

  it('with a background image the Dim slider takes 0 to 80 in steps of 5 and reads "40 %"', async () => {
    ({ unmount } = await mountStudio(
      testDashboard([
        { id: ID(2), background: { imageId: PHOTO.id, dim: 40 } },
      ]),
      testLoad({ images: [PHOTO] }),
    ));
    const background = byRole("group", t.background, inspector());
    expect(background.textContent).toContain("Office.jpg");
    expect(background.textContent).toContain("1,920 × 1,080");
    const dim = byRole("slider", undefined, inspector());
    expect(dim.getAttribute("aria-valuetext")).toBe("40 %");
    expect(dim.getAttribute("min")).toBe("0");
    expect(dim.getAttribute("max")).toBe("80");
    expect(dim.getAttribute("step")).toBe("5");
    // Without a background there is nothing to dim.
    await click(byRole("button", images.remove, background));
    expect(allByRole("slider", undefined, inspector())).toHaveLength(0);
  });

  it("the logo offers the slide's own image or \"Dashboard's logo\"", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2) }]),
      testLoad({ images: [PHOTO] }),
    ));
    const logo = byRole("group", t.logo, inspector());
    expect(logo.textContent).toContain(t.dashboardLogo);
    // The dashboard's logo is no image to remove.
    expect(allByRole("button", images.remove, logo)).toHaveLength(0);
    await click(byRole("button", images.change, logo));
    const flyout = byRole("dialog", images.chooseTitle);
    expect(
      byRole("button", t.dashboardLogo, flyout).getAttribute("aria-pressed"),
    ).toBe("true");
    await click(byRole("button", "Office.jpg", flyout));
    // Chosen: the flyout closes and the slide has its own logo.
    expect(allByRole("dialog", images.chooseTitle)).toHaveLength(0);
    const own = byRole("group", t.logo, inspector());
    expect(own.textContent).toContain("Office.jpg");
    // Remove gives it the dashboard's again, and Change the focus.
    await click(byRole("button", images.remove, own));
    const back = byRole("group", t.logo, inspector());
    expect(back.textContent).toContain(t.dashboardLogo);
    expect(document.activeElement).toBe(byRole("button", images.change, back));
  });

  it("scope fields (ScopeFields) only with shared filters, else the line with a link to the Filters tab", async () => {
    ({ unmount } = await mountStudio(testDashboard([{ id: ID(2) }])));
    expect(inspector().textContent).toContain(t.noFilters);
    expect(allByRole("checkbox", undefined, inspector())).toHaveLength(0);
    await click(byRole("button", t.toFilters, inspector()));
    expect(
      byRole(
        "tab",
        studioEn.studio.inspector.filters,
        inspector(),
      ).getAttribute("aria-selected"),
    ).toBe("true");
    await unmount();
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2) }], {
        settings: {
          ...testDashboard([]).settings,
          dataFilters: [APP],
        },
      }),
    ));
    expect(inspector().textContent).not.toContain(t.noFilters);
    expect(byRole("checkbox", "App", inspector())).toBeDefined();
  });

  it("the scope's values are read at the draft's pinned versions", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), widgets: [pinned] }], {
        settings: {
          ...testDashboard([]).settings,
          dataFilters: [REGION],
        },
      }),
    ));
    await click(byRole("checkbox", "Region", inspector()));
    // Its values are read after the search's pause (150 ms).
    await settle(200);
    const reads = fetch.mock.calls
      .map((call) => call as unknown as [string, RequestInit | undefined])
      .filter(([url]) => String(url).endsWith("/dashboards/tables/values"))
      .map(([, init]) => JSON.parse(String(init?.body)) as unknown);
    expect(reads.length).toBeGreaterThan(0);
    expect(reads[0]).toMatchObject({
      table: { ref: DATASET, version: 3 },
      fieldId: "region",
    });
  });
});

const APP: DashboardDataFilter = {
  id: "app",
  name: "App",
  type: "string",
  mode: "values",
  mappings: [],
  defaultValue: null,
} as DashboardDataFilter;

const DATASET = "00000000-0000-4000-8000-0000000000aa";

const REGION: DashboardDataFilter = {
  id: "region",
  name: "Region",
  type: "string",
  mode: "values",
  mappings: [{ table: DATASET, fieldId: "region" }],
  defaultValue: null,
} as DashboardDataFilter;

/** A measure bound to a table at version 3 (#947). */
const pinned = {
  type: "measure",
  id: ID(20),
  x: 0,
  y: 0,
  w: 6,
  h: 3,
  title: null,
  binding: {
    table: { ref: DATASET, version: 3 },
    values: [{ op: "sum", fieldId: "amount" }],
    groupBy: [],
    exclusions: [],
  },
  options: { view: "value", limit: 20 },
} as unknown as DashboardWidget;

describe("one Undo per action in the Slide tab (#1466)", () => {
  const SCORE: DashboardDataFilter = {
    id: "score",
    name: "Score",
    type: "integer",
    mode: "range",
    mappings: [],
    defaultValue: null,
  } as DashboardDataFilter;

  it("the name typed joins one step; each dim change let go, show on screens, the logo, a scope and the background are one each", async () => {
    ({ unmount } = await mountStudio(
      testDashboard(
        [{ id: ID(2), background: { imageId: PHOTO.id, dim: 40 } }],
        {
          settings: { ...testDashboard([]).settings, dataFilters: [SCORE] },
        },
      ),
      testLoad({ images: [PHOTO] }),
    ));
    const name = byRole("textbox", t.name, inspector());
    await focusOn(name);
    await type(name, "S");
    await type(name, "Sa");
    // Two changes of the slider, each let go (a key, a click on its
    // track): two steps. Joined while dragged: slide-tab-dim.test.tsx.
    const dim = byRole("slider", undefined, inspector());
    await focusOn(dim);
    await type(dim, "45");
    await type(dim, "50");
    await click(byRole("switch", t.showOnScreens, inspector()));
    const logo = byRole("group", t.logo, inspector());
    await click(byRole("button", images.change, logo));
    await click(
      byRole("button", "Office.jpg", byRole("dialog", images.chooseTitle)),
    );
    // A scope: the filter ticked and its range typed.
    await click(byRole("checkbox", "Score", inspector()));
    const from = byRole("textbox", "From", inspector());
    await focusOn(from);
    await type(from, "5");
    await click(
      byRole(
        "button",
        images.remove,
        byRole("group", t.background, inspector()),
      ),
    );
    expect(await undoAll()).toBe(7);
  });
});

describe("the Slide tab's background chosen (#1466)", () => {
  it("a background image chosen and the slide's logo chosen are two steps", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2) }]),
      testLoad({ images: [PHOTO] }),
    ));
    const choose = async (label: string) => {
      await click(
        byRole("button", images.change, byRole("group", label, inspector())),
      );
      await click(
        byRole("button", "Office.jpg", byRole("dialog", images.chooseTitle)),
      );
    };
    await choose(t.background);
    expect(byRole("group", t.background, inspector()).textContent).toContain(
      "Office.jpg",
    );
    await choose(t.logo);
    expect(await undoAll()).toBe(2);
  });
});

describe("a scope's tick is a choice (#1466)", () => {
  const range = (id: string, name: string): DashboardDataFilter =>
    ({
      id,
      name,
      type: "integer",
      mode: "range",
      mappings: [],
      defaultValue: null,
    }) as DashboardDataFilter;

  it("an end typed joins; each untick is its own step, also without a focus move", async () => {
    ({ unmount } = await mountStudio(
      testDashboard(
        [
          {
            id: ID(2),
            scope: {
              score: { kind: "range", from: 1, to: null },
              rank: { kind: "range", from: 2, to: null },
            },
          },
        ],
        {
          settings: {
            ...testDashboard([]).settings,
            dataFilters: [range("score", "Score"), range("rank", "Rank")],
          },
        },
      ),
    ));
    const score = allByRole("textbox", "From", inspector())[0]!;
    await focusOn(score);
    await type(score, "5");
    await type(score, "50");
    // A click that does not take the focus (Safari's on a checkbox): the
    // focus stays in From, and still each untick is a step.
    await pressOnly(byRole("checkbox", "Rank", inspector()));
    await pressOnly(byRole("checkbox", "Score", inspector()));
    expect(await undoAll()).toBe(3);
  });
});
