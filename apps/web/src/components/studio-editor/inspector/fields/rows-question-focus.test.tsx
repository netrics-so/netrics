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
} from "../test-studio";
import { answerDialog } from "../../test-hook";

/*
 * The personal-field question of "Add column" and where the focus goes
 * (Task 16, fix round 1, B-I4), in a file of its own: the question's
 * focus return reads the package's layer stack, which a file's earlier
 * tests leave behind in jsdom. Setup as rows-columns.test.tsx's.
 *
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

describe("the question of a personal column", () => {
  const notAmount = ["country", "city", "store"];
  it("the question of a personal Add column: focus back on Add after Cancel, on the new Field after confirming (B-I4)", async () => {
    await open([{ id: "country" }], notAmount);
    const add = () => byRole("combobox", "Add column", columns());
    await press(add());
    await click(byRole("option", "Amount (personal)"));
    await settle(20);
    // The question has the focus.
    expect(
      document.activeElement?.closest('[data-slot="modal"]'),
    ).not.toBeNull();
    await answerDialog("Cancel");
    await settle(50);
    expect(document.activeElement).toBe(add());
    await press(add());
    await click(byRole("option", "Amount (personal)"));
    await settle(20);
    await answerDialog("Show on screens");
    await settle(50);
    expect(names()).toEqual(["Country", "Amount"]);
    expect(document.activeElement).toBe(
      byRole("combobox", "Field", section("Amount")),
    );
  });
});
