// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget, WorkspaceMetric } from "@netrics/contracts";

import type { StudioLoad } from "../../studio-editor";
import { widgetTargetId } from "../../studio-targets";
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
} from "../test-studio";

/*
 * A latest review's fields (spec "Per type"; web UI redesign, stage 5,
 * Task 17), in the real Studio, by role and name. "Hide this review" asks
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
    data: shownReview ? { review: { id: ID(80) } } : { review: null },
    error: null,
    loading: false,
  }),
}));
let shownReview = true;
const hideReview = vi.fn(async () => undefined);
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  hideReview: (...args: unknown[]) => hideReview(...(args as [])) as unknown,
}));

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  stubStudioBrowser();
  shownReview = true;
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

async function open(tab: "Data" | "Style" = "Data") {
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
    expect(byRole("radio", "3", rating).getAttribute("aria-checked")).toBe(
      "true",
    );
    await click(byRole("radio", "4", rating));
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
    expect(panel().textContent).toContain("Review hidden.");
  });

  it("with no review shown, Hide this review is disabled and says why", async () => {
    shownReview = false;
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
