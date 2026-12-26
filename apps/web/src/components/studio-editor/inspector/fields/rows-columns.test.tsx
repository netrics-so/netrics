// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

import type { Notice } from "@/lib/notify/notice-queue";
import {
  accessibleDescription,
  accessibleName,
  allByRole,
  byRole,
} from "@/test/roles";

import { widgetTargetId } from "../../studio-targets";
import {
  ID,
  click,
  inspector,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  type,
} from "../test-studio";
import { columnCurrencyId } from "./rows-columns";

/*
 * A rows widget's columns in the Studio (spec "Per type", the rows row,
 * "Consistency rules"; web UI redesign, stage 5, Task 16): Move up, Move
 * down and Remove as today's buttons, a removal that never asks and says
 * so with Undo, the focus moved to the next sensible place, and a column's
 * partial currency code held by the Studio's registry.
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
// The server's check of new columns answers at once: nothing personal.
vi.mock("@/lib/rows-probe", () => ({
  probeRowsPersonal: () => Promise.resolve({ checked: true }),
}));

const MODEL = ID(30);

/** A rows widget on the model with these columns (all confirmed). */
const rows = (columns: { id: string; format?: unknown }[]) =>
  ({
    type: "rows",
    id: ID(11),
    x: 0,
    y: 0,
    w: 6,
    h: 4,
    title: null,
    options: {},
    binding: {
      source: { modelId: MODEL },
      columns,
      sort: { columnId: columns[0]!.id, direction: "asc" },
      limit: 10,
      exclusions: [],
      personalFields: ["country", "city", "store", "amount"],
    },
  }) as DashboardWidget;

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  notices.length = 0;
  stubStudioBrowser();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) =>
      String(input).includes("/dashboards/published-models")
        ? new Response(
            JSON.stringify({
              models: [
                {
                  modelId: MODEL,
                  modelName: "Sales",
                  measures: [{ id: "n", name: "N" }],
                  dimensions: [
                    { id: "country", name: "Country", type: "string" },
                    { id: "city", name: "City", type: "string" },
                    { id: "store", name: "Store", type: "string" },
                    { id: "amount", name: "Amount", type: "decimal" },
                  ],
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          )
        : new Response("{}", { status: 503 }),
    ),
  );
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

/** The Studio on a rows widget with `columns`, selected, on its Data tab. */
async function open(columns: { id: string; format?: unknown }[]) {
  const widget = rows(columns);
  ({ unmount } = await mountStudio(
    testDashboard([{ id: ID(2), widgets: [widget] }]),
  ));
  await settle(20);
  await click(document.getElementById(widgetTargetId(widget.id))!);
}

const columns = () => byRole("group", "Columns", inspector());
/** The column sections' names, in order. */
const names = () =>
  allByRole("group", undefined, columns())
    .filter((group) => /^Column \d/.test(accessibleDescription(group)))
    .map((group) => accessibleName(group));
const section = (name: string) => byRole("group", name, columns());
const button = (name: string) => byRole("button", name, columns());

describe("a rows widget's columns", () => {
  it("Move up on the first column and Move down on the last are disabled", async () => {
    await open([{ id: "country" }, { id: "city" }, { id: "store" }]);
    const up = button("Move column 1 up");
    const down = button("Move column 3 down");
    // Disabled with their reason, still in the tab order.
    expect(up.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(up)).toContain("It is the first column.");
    expect(down.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(down)).toContain("It is the last column.");
    expect(button("Move column 2 up").getAttribute("aria-disabled")).toBeNull();
    expect(
      button("Move column 1 down").getAttribute("aria-disabled"),
    ).toBeNull();
    // Pressing a disabled one moves nothing.
    await click(up);
    expect(names()).toEqual(["Country", "City", "Store"]);
  });

  it("Remove removes without a question and notifies with Undo", async () => {
    await open([{ id: "country" }, { id: "city" }, { id: "store" }]);
    await click(button("Remove column 2"));
    // No question: the column is gone at once.
    expect(
      document.querySelector('[role="alertdialog"], [role="dialog"]'),
    ).toBeNull();
    expect(names()).toEqual(["Country", "Store"]);
    const notice = notices.at(-1)!;
    expect(notice.title).toBe("Column “City” removed.");
    // Its Undo brings exactly that column back, in its place.
    await act(async () => notice.action!.onAction());
    await settle();
    expect(names()).toEqual(["Country", "City", "Store"]);
  });

  it("the only column cannot be removed, and says why", async () => {
    await open([{ id: "country" }]);
    const remove = button("Remove column 1");
    expect(remove.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(remove)).toContain(
      "A rows widget shows at least one column.",
    );
    await click(remove);
    expect(names()).toEqual(["Country"]);
    expect(notices).toHaveLength(0);
  });

  it("Move keeps the focus on the moved column's button, or its other one when that is disabled", async () => {
    await open([{ id: "country" }, { id: "city" }, { id: "store" }]);
    await click(button("Move column 3 up"));
    expect(names()).toEqual(["Country", "Store", "City"]);
    // Store is column 2 now; the focus went with it.
    expect(document.activeElement).toBe(button("Move column 2 up"));
    await click(button("Move column 2 up"));
    expect(names()).toEqual(["Store", "Country", "City"]);
    // First now: its Move up is disabled, so Move down has the focus.
    expect(document.activeElement).toBe(button("Move column 1 down"));
    await click(button("Move column 1 down"));
    expect(names()).toEqual(["Country", "Store", "City"]);
    expect(document.activeElement).toBe(button("Move column 2 down"));
  });

  it("Remove moves the focus to the next column, else the previous one", async () => {
    await open([{ id: "country" }, { id: "city" }, { id: "store" }]);
    await click(button("Remove column 1"));
    expect(names()).toEqual(["City", "Store"]);
    expect(document.activeElement).toBe(
      byRole("combobox", "Field", section("City")),
    );
    await click(button("Remove column 2"));
    expect(names()).toEqual(["City"]);
    expect(document.activeElement).toBe(
      byRole("combobox", "Field", section("City")),
    );
  });

  it("Add column puts the focus on the new column's field", async () => {
    await open([{ id: "country" }]);
    await click(byRole("combobox", "Add column", columns()));
    await click(byRole("option", "Store"));
    await settle(20);
    expect(names()).toEqual(["Country", "Store"]);
    expect(document.activeElement).toBe(
      byRole("combobox", "Field", section("Store")),
    );
  });

  it("a partial currency code in a column refuses Save, its issue focuses the box, and it goes with its column", async () => {
    await open([
      { id: "country" },
      { id: "amount", format: { kind: "currency", currency: "USD" } },
    ]);
    const box = () =>
      document.getElementById(
        columnCurrencyId(ID(11), "amount"),
      ) as HTMLInputElement | null;
    expect(box()!.value).toBe("USD");
    await type(box()!, "eu");
    expect(box()!.value).toBe("EU");
    const bar = document.querySelector<HTMLElement>(
      '[data-testid="studio-bar"]',
    )!;
    await click(byRole("button", "Save", bar));
    await settle();
    const item = byRole("link", "Finish or clear “Amount: currency code”.");
    await click(item);
    await settle(50);
    expect(document.activeElement).toBe(box());
    // The column removed: nothing is held up; Undo brings the code back.
    await click(button("Remove column 2"));
    expect(
      document.body.textContent?.includes(
        "Finish or clear “Amount: currency code”.",
      ),
    ).toBe(false);
    await act(async () => notices.at(-1)!.action!.onAction());
    await settle();
    expect(box()!.value).toBe("EU");
  });
});
