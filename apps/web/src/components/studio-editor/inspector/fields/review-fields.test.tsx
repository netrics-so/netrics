// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget, WorkspaceMetric } from "@netrics/contracts";

import type { StudioLoad } from "../../context/studio-load";
import { widgetTargetId } from "../../shared/studio-targets";
import { accessibleDescription, allByRole, byRole } from "@/test/roles";

import {
  ID,
  click,
  inspector,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  testLoad,
  chooseOption,
  undoAll,
} from "../test-studio";

/*
 * A latest review's fields (spec "Per type"; web UI redesign, stage 5,
 * in the real Studio, by role and name. "Hide this review" asks
 * first now ("Hide this review on every screen?"), then calls the API.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

// The review the canvas shows now, and the API's hide.
vi.mock("@/components/studio/use-widget-data", async (original) => ({
  ...(await original<typeof import("@/components/studio/use-widget-data")>()),
  useLatestReviewData: () => ({
    data:
      shown.state === "loading"
        ? null
        : { review: shown.state === "none" ? null : { id: shown.state } },
    error: null,
    loading: shown.state === "loading",
  }),
  // The next review takes the hidden one's place.
  reloadReviews: () => {
    shown.state = ID(81);
  },
}));
const shown = vi.hoisted(() => ({ state: "" as string }));
const hideReview = vi.fn(async () => undefined);
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  hideReview: (...args: unknown[]) => hideReview(...(args as [])) as unknown,
}));

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  stubStudioBrowser();
  shown.state = ID(80);
  hideReview.mockClear();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const ratings = {
  connectionId: ID(9),
  connectionName: "App Store",
  key: "asc.ratings",
  name: "Ratings",
  description: "",
  kind: "delta",
  unit: "count",
  granularity: "day",
  dimensions: ["resource"],
  aggregations: ["sum"],
  better: "higher",
  role: "primary",
} as unknown as WorkspaceMetric;

const review = {
  type: "review",
  id: ID(11),
  x: 0,
  y: 0,
  w: 4,
  h: 3,
  title: null,
  connectionId: ID(9),
  dimensions: {},
  resourceName: null,
  imageId: null,
  filterExclusions: [],
  options: { minRating: 3, requireText: true, showAuthor: true },
} as unknown as DashboardWidget;

const panel = () =>
  inspector().querySelector<HTMLElement>(
    '[role="tabpanel"]:not([hidden]):not([data-hidden])',
  )!;

async function open(
  tab: "Data" | "Style" = "Data",
  more: Record<string, unknown> = {},
) {
  ({ unmount } = await mountStudio(
    testDashboard([{ id: ID(2), widgets: [review] }]),
    testLoad({
      metrics: [ratings],
      connections: {
        [ID(9)]: {
          name: "App Store",
          connectorId: "app-store-connect",
          state: { status: "ok" },
        },
        [ID(8)]: {
          name: "Shop",
          connectorId: "demo",
          state: { status: "ok" },
        },
        ...more,
      },
    } as unknown as Partial<StudioLoad>),
  ));
  await settle(20);
  await click(document.getElementById(widgetTargetId(review.id))!);
  await click(byRole("tab", new RegExp(`^${tab}`), inspector()));
}

describe("a review's Data tab", () => {
  it("has the connection (only those with reviews), the app, the lowest rating and only with text", async () => {
    await open();
    const connection = byRole("combobox", "Connection", panel());
    expect(connection.textContent).toContain("App Store");
    await click(connection);
    expect(allByRole("option").map((option) => option.textContent)).toEqual([
      "App Store",
    ]);
    await click(allByRole("option")[0]!);
    expect(byRole("combobox", "App", panel()).textContent).toContain(
      "All apps",
    );
    const rating = byRole("radiogroup", "Lowest rating", panel());
    expect(allByRole("radio", undefined, rating)).toHaveLength(5);
    expect(
      byRole("radio", "3 stars and up", rating).getAttribute("aria-checked"),
    ).toBe("true");
    expect(byRole("radio", "1 star and up", rating).textContent).toBe("1");
    await click(byRole("radio", "4 stars and up", rating));
    expect(document.body.textContent).toContain("Unsaved changes");
    expect(
      byRole("switch", "Only reviews with text", panel()).getAttribute(
        "aria-checked",
      ),
    ).toBe("true");
  });

  it("Hide this review asks first; Cancel calls nothing", async () => {
    await open();
    await click(byRole("button", "Hide this review", panel()));
    const question = byRole("alertdialog", "Hide this review on every screen?");
    await click(byRole("button", "Cancel", question));
    await settle(20);
    expect(hideReview).not.toHaveBeenCalled();
    // Asked again and confirmed: the review shown is hidden.
    await click(byRole("button", "Hide this review", panel()));
    await click(
      byRole(
        "button",
        "Hide review",
        byRole("alertdialog", "Hide this review on every screen?"),
      ),
    );
    await settle(20);
    expect(hideReview).toHaveBeenCalledWith(ID(3), ID(9), ID(80));
  });

  it("with no review shown, Hide this review is disabled and says why", async () => {
    shown.state = "none";
    await open();
    const hide = byRole("button", "Hide this review", panel());
    expect(hide.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(hide)).toContain(
      "No review is shown right now.",
    );
  });
});

describe("a review's Style tab", () => {
  it("has Show author and the app icon, none chosen", async () => {
    await open("Style");
    expect(
      byRole("switch", "Show author", panel()).getAttribute("aria-checked"),
    ).toBe("true");
    const icon = byRole("group", "App icon", panel());
    expect(icon.textContent).toContain("None");
    expect(allByRole("button", /^Change/, icon)).toHaveLength(1);
  });
});

/*
 * Only the outcome is live, an error looks
 * and is announced as one, "Review hidden." goes when the next review
 * shows, the focus is back on the button after the question, and while
 * the review loads the button says so.
 */
describe("Hide this review: its outcome", () => {
  it("a failed hide is an alert with the API's words; the button works again", async () => {
    hideReview.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await open();
    const button = () => byRole("button", "Hide this review", panel());
    // The help is the button's description, not a live line.
    expect(accessibleDescription(button())).toContain("the next one takes");
    expect(panel().querySelector('[role="status"]')?.textContent ?? "").toBe(
      "",
    );
    await click(button());
    await click(
      byRole(
        "button",
        "Hide review",
        byRole("alertdialog", "Hide this review on every screen?"),
      ),
    );
    await settle(20);
    const alert = byRole("alert", undefined, panel());
    expect(alert.textContent).not.toBe("");
    expect(button().getAttribute("aria-disabled")).not.toBe("true");
  });

  it("Review hidden. lands in a status region already in the tree and survives the reload; the focus is back on the button", async () => {
    await open();
    // Before the outcome: the region is there and not hidden (an empty
    // live region taken out of the tree would not announce its text).
    const region = byRole("status", undefined, panel());
    expect(region.textContent).toBe("");
    // jsdom computes no styles: the class list is pinned to the package's
    // live-line pattern (out of the layout while empty), so a change to
    // any other way of hiding it (hidden, invisible, sr-only) fails here.
    const classes = region.className.split(/\s+/);
    expect(classes).toContain("empty:absolute");
    expect(
      classes.filter((name) => /hidden|invisible|sr-only|none/.test(name)),
    ).toEqual([]);
    await click(byRole("button", "Hide this review", panel()));
    await click(
      byRole(
        "button",
        "Hide review",
        byRole("alertdialog", "Hide this review on every screen?"),
      ),
    );
    await settle(400);
    expect(document.activeElement).toBe(
      byRole("button", "Hide this review", panel()),
    );
    // The reload brought the next review: the outcome stays, in the same
    // region.
    await click(byRole("switch", "Only reviews with text", panel()));
    expect(byRole("status", undefined, panel())).toBe(region);
    expect(region.textContent).toBe("Review hidden.");
  });

  it("Review hidden. goes when the widget's source changes (another review shows), also on the way back", async () => {
    await open("Data", {
      [ID(7)]: {
        name: "Second store",
        connectorId: "app-store-connect",
        state: { status: "ok" },
      },
    });
    await click(byRole("button", "Hide this review", panel()));
    await click(
      byRole(
        "button",
        "Hide review",
        byRole("alertdialog", "Hide this review on every screen?"),
      ),
    );
    await settle(20);
    expect(byRole("status", undefined, panel()).textContent).toBe(
      "Review hidden.",
    );
    // Another connection: nothing was hidden there.
    await click(byRole("combobox", "Connection", panel()));
    await click(byRole("option", "Second store"));
    await settle(20);
    expect(byRole("status", undefined, panel()).textContent).toBe("");
    // And back: the earlier outcome does not come back.
    // The list's close after the first choice may still be running: open
    // it again until it says so.
    const connection = byRole("combobox", "Connection", panel());
    await click(connection);
    await settle(20);
    if (connection.getAttribute("aria-expanded") !== "true") {
      await click(connection);
      await settle(20);
    }
    await click(
      allByRole("option").find((option) =>
        option.textContent?.includes("App Store"),
      )!,
    );
    await settle(20);
    expect(byRole("status", undefined, panel()).textContent).toBe("");
  });

  it("a Hide still running belongs to its source: another source's button is not busy, and its answer after the way back shows nothing", async () => {
    let answer: () => void = () => {};
    hideReview.mockImplementationOnce(
      () =>
        new Promise<undefined>(
          (resolve) => (answer = () => resolve(undefined)),
        ),
    );
    await open("Data", {
      [ID(7)]: {
        name: "Second store",
        connectorId: "app-store-connect",
        state: { status: "ok" },
      },
    });
    await click(byRole("button", "Hide this review", panel()));
    await click(
      byRole(
        "button",
        "Hide review",
        byRole("alertdialog", "Hide this review on every screen?"),
      ),
    );
    await settle(20);
    expect(
      byRole("button", "Hide this review", panel()).getAttribute("aria-busy"),
    ).toBe("true");
    // Another connection while the hide runs: its review is not hiding.
    const choose = async (name: string) => {
      const connection = byRole("combobox", "Connection", panel());
      await click(connection);
      await settle(20);
      if (connection.getAttribute("aria-expanded") !== "true") {
        await click(connection);
        await settle(20);
      }
      await click(
        allByRole("option").find((option) =>
          option.textContent?.includes(name),
        )!,
      );
      await settle(20);
    };
    await choose("Second store");
    expect(
      byRole("button", "Hide this review", panel()).getAttribute("aria-busy"),
    ).not.toBe("true");
    // Back to the first, then the answer comes: no note, as it was asked
    // before the widget left that source.
    await choose("App Store");
    await act(async () => {
      answer();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(byRole("status", undefined, panel()).textContent).toBe("");
  });

  it("while the review loads, the button is disabled and says so", async () => {
    shown.state = "loading";
    await open();
    const hide = byRole("button", "Hide this review", panel());
    expect(hide.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(hide)).toContain("Loading the review");
    expect(accessibleDescription(hide)).not.toContain("No review is shown");
  });
});

describe("one Undo per action in the review editor (#1466)", () => {
  it("an app picked, back to all apps, the lowest rating and Only with text are four steps", async () => {
    const stub = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
        String(input).includes("/metrics/resources")
          ? Response.json({
              resources: [
                { id: "app-1", name: "Wurfel" },
                { id: "app-2", name: "Voila" },
              ],
              resourceNoun: { singular: "app", plural: "apps" },
            })
          : stub(input, init),
      ),
    );
    await open();
    await settle(50);
    const app = () => byRole("combobox", "App", panel());
    await chooseOption(app(), "Wurfel");
    expect(app().textContent).toContain("Wurfel");
    await chooseOption(app(), "All apps");
    await click(
      byRole(
        "radio",
        "4 stars and up",
        byRole("radiogroup", "Lowest rating", panel()),
      ),
    );
    await click(byRole("switch", "Only reviews with text", panel()));
    expect(await undoAll()).toBe(4);
  });
});
