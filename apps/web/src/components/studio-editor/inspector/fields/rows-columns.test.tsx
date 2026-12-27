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

import { widgetTargetId } from "../../shared/studio-targets";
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
import { answerDialog } from "../../test-hook";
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
const OTHER = ID(31);

/** A rows widget on the model with these columns (all confirmed). */
const rows = (
  columns: { id: string; format?: unknown }[],
  confirmed = ["country", "city", "store", "amount"],
) =>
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
      personalFields: confirmed,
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
                  // Classified: the amount is personal (it asks unless
                  // confirmed), the rest is not.
                  dimensions: [
                    {
                      id: "country",
                      name: "Country",
                      type: "string",
                      personal: false,
                    },
                    {
                      id: "city",
                      name: "City",
                      type: "string",
                      personal: false,
                    },
                    {
                      id: "store",
                      name: "Store",
                      type: "string",
                      personal: false,
                    },
                    {
                      id: "amount",
                      name: "Amount",
                      type: "decimal",
                      personal: true,
                      personalFieldIds: ["amount"],
                    },
                  ],
                },
                {
                  modelId: OTHER,
                  modelName: "Costs",
                  measures: [{ id: "n", name: "N" }],
                  dimensions: [
                    {
                      id: "amount",
                      name: "Amount",
                      type: "decimal",
                      personal: false,
                    },
                    {
                      id: "store",
                      name: "Store",
                      type: "string",
                      personal: false,
                    },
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
async function open(
  columns: { id: string; format?: unknown }[],
  confirmed?: string[],
) {
  const widget = rows(columns, confirmed);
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
/**
 * Opens a Select or Combobox with a plain click (as a key would): jsdom
 * does not open Base UI's popup again from pointer events after it closed.
 */
async function press(control: HTMLElement) {
  await act(async () => control.click());
  await settle();
}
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
    await press(byRole("combobox", "Add column", columns()));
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

describe("a rows widget's columns, fix round 1", () => {
  const bar = () =>
    document.querySelector<HTMLElement>('[data-testid="studio-bar"]')!;
  const box = () =>
    document.getElementById(
      columnCurrencyId(ID(11), "amount"),
    ) as HTMLInputElement | null;
  const held = () =>
    document.body.textContent?.includes(
      "Finish or clear “Amount: currency code”.",
    ) ?? false;
  /** The column's format list (its name changed in fix round 1). */
  const formatOf = (name: string) =>
    byRole("combobox", /^(Format|Number format)$/, section(name));
  const removal = () =>
    notices.filter((notice) => /^Column /.test(notice.title)).at(-1)!;
  /** Everything confirmed but the amount: adding it asks. */
  const notAmount = ["country", "city", "store"];
  const amountInCurrency = [
    { id: "country" },
    { id: "amount", format: { kind: "currency", currency: "USD" } },
  ];

  it("a column removed keeps its Undo when another tab shows or the widget is left (A-I1)", async () => {
    await open([{ id: "country" }, { id: "city" }, { id: "store" }]);
    await click(button("Remove column 2"));
    expect(names()).toEqual(["Country", "Store"]);
    // Another tab, then Done: the widget's fields go away; the notice's
    // Undo still undoes the removal.
    await click(byRole("tab", "Style", inspector()));
    await click(byRole("button", "Done", inspector()));
    await act(async () => removal().action!.onAction());
    await settle();
    await click(document.getElementById(widgetTargetId(ID(11)))!);
    await click(byRole("tab", "Data", inspector()));
    expect(names()).toEqual(["Country", "City", "Store"]);
  });

  it("a code typed for one source's Amount is not another source's Amount's (A-I2)", async () => {
    await open(amountInCurrency);
    await type(box()!, "eu");
    expect(box()!.value).toBe("EU");
    // Another source with an Amount, accepted (nothing asks).
    await press(byRole("combobox", "Source", inspector()));
    await click(byRole("option", /Costs$/));
    await settle(20);
    expect(byRole("combobox", "Source", inspector()).textContent).toContain(
      "Costs",
    );
    await press(formatOf("Amount"));
    await click(byRole("option", "Amount of money"));
    expect(box()!.value).toBe("");
    await click(byRole("button", "Save", bar()));
    await settle();
    expect(held()).toBe(false);
  });

  it("a cancelled Add column keeps a removed column's code for Undo (A-I2)", async () => {
    await open(amountInCurrency, notAmount);
    await type(box()!, "eu");
    await click(button("Remove column 2"));
    const removed = removal();
    expect(held()).toBe(false);
    // Amount asked for again (personal, no longer confirmed), cancelled.
    const add = byRole("combobox", "Add column", columns());
    await press(add);
    await click(byRole("option", "Amount (personal)"));
    await settle(20);
    await answerDialog("Cancel");
    await settle(20);
    expect(names()).toEqual(["Country"]);
    // The removal undone: the column and the code it held are back.
    await act(async () => removed.action!.onAction());
    await settle();
    expect(box()!.value).toBe("EU");
    await click(byRole("button", "Save", bar()));
    await settle();
    expect(held()).toBe(true);
  });

  it("a type changed and back starts without the old column's code (A-I2)", async () => {
    await open(amountInCurrency);
    await type(box()!, "eu");
    await press(byRole("combobox", "Type", inspector()));
    await click(byRole("option", /^Text/));
    await settle(20);
    await press(byRole("combobox", "Type", inspector()));
    await click(byRole("option", /^Rows/));
    await settle(20);
    // A new binding: Amount added again (asked and confirmed) and given
    // a currency shows an empty box, and nothing is held.
    await press(byRole("combobox", "Add column", columns()));
    await click(byRole("option", "Amount (personal)"));
    await settle(20);
    await answerDialog("Show on screens");
    await settle(20);
    await press(formatOf("Amount"));
    await click(byRole("option", "Amount of money"));
    expect(box()!.value).toBe("");
    await click(byRole("button", "Save", bar()));
    await settle();
    expect(held()).toBe(false);
  });

  it("an edited heading keeps the column's code; another format kind drops it (A-I2)", async () => {
    await open(amountInCurrency);
    await type(box()!, "eu");
    await type(byRole("textbox", "Heading", section("Amount")), "Fee");
    expect(box()!.value).toBe("EU");
    await click(byRole("button", "Save", bar()));
    await settle();
    expect(
      document.body.textContent?.includes(
        "Finish or clear “Fee: currency code”.",
      ),
    ).toBe(true);
    await press(formatOf("Fee"));
    await click(byRole("option", "Number"));
    expect(
      document.body.textContent?.includes(
        "Finish or clear “Fee: currency code”.",
      ),
    ).toBe(false);
  });

  it("the notice's Undo takes back exactly the removal, not the edits before it", async () => {
    await open([{ id: "country" }, { id: "city" }, { id: "store" }]);
    await type(byRole("textbox", "Heading", section("Country")), "Land");
    await click(button("Move column 3 up"));
    expect(names()).toEqual(["Land", "Store", "City"]);
    await click(button("Remove column 3"));
    expect(names()).toEqual(["Land", "Store"]);
    await act(async () => removal().action!.onAction());
    await settle();
    expect(names()).toEqual(["Land", "Store", "City"]);
  });

  it("the Style tab says where the columns' number formats are (B-I3)", async () => {
    await open([{ id: "country" }]);
    await click(byRole("tab", "Style", inspector()));
    expect(
      inspector().textContent?.includes(
        "Number formats are set per column, on the Data tab.",
      ),
    ).toBe(true);
  });

  it("a cancelled Add column does not pull the focus later (minor)", async () => {
    await open([{ id: "country" }, { id: "amount" }], notAmount);
    await click(button("Remove column 2"));
    const removed = removal();
    // Amount asked for again, cancelled: nothing is added.
    await press(byRole("combobox", "Add column", columns()));
    await click(byRole("option", "Amount (personal)"));
    await settle(20);
    await answerDialog("Cancel");
    await settle(20);
    expect(names()).toEqual(["Country"]);
    // Later, working elsewhere, the removal is undone: Amount is back, and
    // the focus stays where the person is.
    const heading = byRole("textbox", "Heading", section("Country"));
    heading.focus();
    await act(async () => removed.action!.onAction());
    await settle(20);
    expect(names()).toEqual(["Country", "Amount"]);
    expect(document.activeElement).toBe(heading);
  });
});
