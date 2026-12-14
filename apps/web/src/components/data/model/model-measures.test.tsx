// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ModelMeasure, SemanticModelDefinition } from "@netrics/domain";
import { choose, click, optionsOf, settle, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  accessibleName,
  allByRole,
  byRole,
  queryByRole,
} from "@/test/roles";
import {
  bodyRows,
  browserStubs,
  draft,
  headerButton,
  impact,
  model,
  openEditor,
  orders,
  press,
  previous,
  revenue,
  rolling,
  sales,
  apps,
  source,
  stubApi,
  unavailable,
  unmountEditor,
  writes,
} from "./model-test-kit";

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

beforeEach(browserStubs);
afterEach(unmountEditor);

const table = () => byRole("table", "Measures of the model");
const flyout = () => byRole("dialog");
/** The button over a measure's row that opens its flyout. */
const rowButton = (name: string) =>
  allByRole("button", new RegExp("^" + name), table())[0]!;
async function menu(name: string, item: string) {
  await click(byRole("button", `Actions for ${name}`, table()));
  return byRole("menuitem", item);
}
async function open(
  measures: SemanticModelDefinition["measures"],
  locale: "en" | "de" = "en",
  extra: Partial<SemanticModelDefinition> = {},
) {
  stubApi();
  await openEditor(draft(model(measures, extra)), locale);
}

describe("the Measures tab", () => {
  it.each([
    ["en", "Sum of Amount in Sales", "Count of rows in Sales", "Automatic"],
    [
      "de",
      "Summe von Amount in Sales",
      "Anzahl der Zeilen in Sales",
      "Automatisch",
    ],
  ] as const)(
    "lists the measures in the model's order with what each computes (%s)",
    async (locale, sum, count, auto) => {
      await open(
        [{ ...revenue, format: { kind: "currency" } }, orders],
        locale,
      );
      const rows = bodyRows(
        locale === "de" ? "Kennzahlen des Modells" : "Measures of the model",
      );
      expect(rows.map((row) => row.textContent)).toEqual([
        expect.stringContaining("Revenue" + sum),
        expect.stringContaining("Orders" + count),
      ]);
      expect(rows[0]!.textContent).toContain(
        locale === "de" ? "Geldbetrag" : "Amount of money",
      );
      expect(rows[1]!.textContent).toContain(auto);
      // No status column while nothing is wrong.
      expect(
        allByRole("columnheader", undefined, rows[0]!.closest("table")!).map(
          (header) => header.textContent,
        ),
      ).not.toContain("Status");
    },
  );

  it("0 measures shows the empty state with New measure", async () => {
    await open([]);
    await click(byRole("tab", /^Measures/));
    const empty = document.querySelector<HTMLElement>(
      '[data-model-tab="measures"]',
    )!;
    expect(empty.textContent).toContain("No measures yet");
    const buttons = allByRole("button", "New measure");
    // Only the empty state's: the toolbar's waits for a first measure.
    expect(buttons).toHaveLength(1);
    expect(empty.contains(buttons[0]!)).toBe(true);
    await click(buttons[0]!);
    expect(accessibleName(flyout())).toBe("New measure");
  });

  it("a measure name of 200 characters is cut in the list with a title", async () => {
    const long = "Revenue".padEnd(200, "x");
    await open([
      {
        ...revenue,
        name: long,
        aggregate: { ...revenue.aggregate, name: long },
      },
    ]);
    const name = [
      ...table().querySelectorAll<HTMLElement>('[data-slot="truncate"]'),
    ].find((cut) => cut.textContent === long)!;
    // jsdom lays nothing out: the cell reports a cut line.
    Object.defineProperty(name, "scrollWidth", { value: 900 });
    Object.defineProperty(name, "clientWidth", { value: 200 });
    await act(async () => {
      name.dispatchEvent(new Event("pointerover", { bubbles: true }));
      name.dispatchEvent(new PointerEvent("pointerenter"));
    });
    expect(name.getAttribute("title")).toBe(long);
    // The flyout's title holds it whole.
    await click(rowButton("Revenue"));
    expect(accessibleName(flyout())).toBe(long);
  });

  it("New measure waits for a table, and says so", async () => {
    stubApi();
    await openEditor(draft(model([], { datasets: [] })));
    await click(byRole("tab", /^Measures/));
    const add = byRole("button", "New measure");
    expect(unavailable(add)).toBe(true);
    expect(accessibleDescription(add)).toBe(
      "Add a table first: a measure reads one.",
    );
  });
});

describe("a measure's flyout", () => {
  it.each([
    ["en", "Measure name", "e.g. Revenue", "Add measure", "Enter a name."],
    [
      "de",
      "Kennzahlname",
      "z. B. Umsatz",
      "Kennzahl hinzufügen",
      "Gib einen Namen ein.",
    ],
  ] as const)(
    "starts a new measure empty, says what is missing at its field and adds it as one step (%s)",
    async (locale, label, placeholder, add, missing) => {
      await open([revenue], locale);
      await click(
        allByRole(
          "button",
          locale === "de" ? "Neue Kennzahl" : "New measure",
        )[0]!,
      );
      const name = byRole("textbox", label, flyout()) as HTMLInputElement;
      expect(name.value).toBe("");
      expect(name.placeholder).toBe(placeholder);
      await settle(40);
      expect(document.activeElement).toBe(name);
      await click(byRole("button", add));
      await settle(40);
      expect(name.getAttribute("aria-invalid")).toBe("true");
      expect(accessibleDescription(name)).toBe(missing);
      expect(document.activeElement).toBe(name);
      await typeInto(name, "Total orders");
      await click(byRole("button", add));
      await settle(40);
      expect(queryByRole("dialog")).toBeNull();
      const rows = bodyRows(
        locale === "de" ? "Kennzahlen des Modells" : "Measures of the model",
      );
      expect(rows.map((row) => row.textContent?.slice(0, 12))).toEqual([
        "RevenueSum o"
          .slice(0, 12)
          .replace("Sum o", locale === "de" ? "Summe" : "Sum o"),
        "Total orders",
      ]);
      // Previewed from the start; one undo step takes it out again.
      expect(
        byRole(
          "checkbox",
          "Total orders",
          byRole(
            "group",
            locale === "de"
              ? "Kennzahlen für die Vorschau"
              : "Measures to preview",
          ),
        ),
      ).toBeTruthy();
      await click(byRole("button", locale === "de" ? "Rückgängig" : "Undo"));
      expect(
        bodyRows(
          locale === "de" ? "Kennzahlen des Modells" : "Measures of the model",
        ),
      ).toHaveLength(1);
    },
  );

  it("a measure flyout with unsaved input asks before closing by Escape", async () => {
    await open([revenue]);
    await click(rowButton("Revenue"));
    const name = byRole(
      "textbox",
      "Measure name",
      flyout(),
    ) as HTMLInputElement;
    await typeInto(name, "Gross revenue");
    name.focus();
    await press("Escape");
    const question = byRole("alertdialog", "Discard your changes?");
    await click(byRole("button", "Keep editing", question));
    // Still open, the typed text kept.
    expect(name.isConnected).toBe(true);
    expect(name.value).toBe("Gross revenue");
    name.focus();
    await press("Escape");
    await click(byRole("button", "Discard", byRole("alertdialog")));
    await settle(40);
    expect(queryByRole("dialog")).toBeNull();
    expect(bodyRows("Measures of the model")[0]!.textContent).toContain(
      "Revenue",
    );
    expect(bodyRows("Measures of the model")[0]!.textContent).not.toContain(
      "Gross",
    );
    // Unchanged, Cancel closes at once.
    await click(rowButton("Revenue"));
    await click(byRole("button", "Cancel", flyout()));
    await settle(40);
    expect(queryByRole("alertdialog")).toBeNull();
    expect(queryByRole("dialog")).toBeNull();
  });

  it("reports typed input it has not applied as unsaved, so Back and reload ask", async () => {
    stubApi();
    const reports: boolean[] = [];
    await openEditor(draft(model([revenue])), "en", [sales, apps], (dirty) =>
      reports.push(dirty),
    );
    expect(reports.at(-1)).toBe(false);
    await click(rowButton("Revenue"));
    expect(reports.at(-1)).toBe(false);
    await typeInto(byRole("textbox", "Measure name", flyout()), "Gross");
    await settle(20);
    // The model itself is unchanged; the flyout's input is unsaved work.
    expect(reports.at(-1)).toBe(true);
    await press("Escape");
    await click(byRole("button", "Discard", byRole("alertdialog")));
    await settle(40);
    expect(reports.at(-1)).toBe(false);
    // Closed, the focus goes back to the row it was opened from (a click
    // focuses nothing in Safari and Firefox on macOS, as in jsdom).
    await click(rowButton("Revenue"));
    await click(byRole("button", "Cancel", flyout()));
    for (
      let i = 0;
      i < 50 && document.querySelector('[data-slot="flyout"]');
      i++
    )
      await settle(20);
    expect(document.activeElement).toBe(rowButton("Revenue"));
  });

  it("applies an edit as one undo step; a second submit adds nothing", async () => {
    await open([revenue]);
    await click(rowButton("Revenue"));
    await typeInto(byRole("textbox", "Measure name", flyout()), "Net revenue");
    const apply = byRole("button", "Apply changes");
    await act(async () => {
      apply.click();
      apply.click();
    });
    await settle(40);
    const rows = bodyRows("Measures of the model");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.textContent).toContain("Net revenue");
    await click(byRole("button", "Undo"));
    expect(bodyRows("Measures of the model")[0]!.textContent).toContain(
      "RevenueSum",
    );
  });

  it("offers only number columns to sum, every column to count, and drops a column the new aggregation cannot read", async () => {
    await open([revenue, orders]);
    await click(rowButton("Revenue"));
    expect(await optionsOf(byRole("combobox", "Column", flyout()))).toEqual([
      "Amount",
    ]);
    await click(byRole("button", "Cancel", flyout()));
    await settle(40);
    await click(rowButton("Orders"));
    const column = byRole("combobox", "Column", flyout());
    expect(await optionsOf(column)).toEqual([
      "Date",
      "Ordered at",
      "App",
      "Amount",
    ]);
    await choose(column, "App");
    await choose(byRole("combobox", "Aggregation", flyout()), "Sum");
    expect(byRole("combobox", "Column", flyout()).textContent).toBe("Choose…");
  });

  it("keeps a stored column that no longer fits, explained, and still applies", async () => {
    const textSum = {
      ...revenue,
      aggregate: { ...revenue.aggregate, fieldId: "app" },
    };
    await open([textSum]);
    // The tab is marked; the row says why.
    expect(accessibleName(byRole("tab", /^Measures/))).toContain(
      "needs attention",
    );
    const row = bodyRows("Measures of the model")[0]!;
    expect(row.textContent).toContain("Error");
    expect(row.textContent).toContain("App does not fit Sum.");
    await click(rowButton("Revenue"));
    const column = byRole("combobox", "Column", flyout());
    expect(column.textContent).toBe("App (does not fit)");
    expect(accessibleDescription(column)).toMatch(/^App does not fit Sum\./);
    await typeInto(byRole("textbox", "Measure name", flyout()), "Apps");
    await click(byRole("button", "Apply changes"));
    await settle(40);
    expect(queryByRole("dialog")).toBeNull();
  });

  it("adds a new measure, and one switched to Aggregate, on the first table of the model the catalog knows (Task 29, bug 5)", async () => {
    // "gone" is chosen first but not in the catalog any more; then Apps
    // and Sales, which the catalog lists the other way round.
    stubApi();
    await openEditor(
      draft(
        model(
          [
            {
              id: "f",
              name: "Fixed",
              kind: "formula",
              expression: { kind: "literal", type: "integer", value: 1 },
            },
          ],
          { datasets: ["gone", "apps", "sales"] },
        ),
      ),
    );
    await click(byRole("tab", /^Measures/));
    await click(allByRole("button", "New measure")[0]!);
    expect(byRole("combobox", "Table", flyout()).textContent).toContain("Apps");
    await click(byRole("button", "Cancel", flyout()));
    await settle(40);
    await click(rowButton("Fixed"));
    await choose(
      byRole("combobox", "Measure type", flyout()),
      "Aggregate a column",
    );
    expect(byRole("combobox", "Table", flyout()).textContent).toContain("Apps");
    await click(byRole("button", "Apply changes"));
    await settle(40);
    expect(bodyRows("Measures of the model")[0]!.textContent).toContain(
      "Count of rows in Apps",
    );
  });

  it("duplicates a measure after it, as a copy that applies on its own", async () => {
    await open([revenue, orders]);
    await click(await menu("Revenue", "Duplicate"));
    const name = byRole(
      "textbox",
      "Measure name",
      flyout(),
    ) as HTMLInputElement;
    expect(name.value).toBe("Revenue (copy)");
    expect(accessibleName(flyout())).toBe("New measure");
    await click(byRole("button", "Add measure"));
    await settle(40);
    expect(
      bodyRows("Measures of the model").map(
        (row) => row.textContent?.split("Sum")[0]?.split("Count")[0],
      ),
    ).toEqual(["Revenue", "Revenue (copy)", "Orders"]);
  });
});

describe("removing a measure", () => {
  it("is refused while other measures read it, naming them", async () => {
    const share: ModelMeasure = {
      id: "share",
      name: "Share",
      kind: "formula",
      expression: { kind: "field", fieldId: "orders" },
    };
    await open([revenue, rolling, previous, orders, share]);
    for (const [name, users] of [
      ["Revenue", "Revenue 7 days"],
      ["Revenue 7 days", "Revenue last week"],
      ["Orders", "Share"],
    ] as const) {
      const remove = await menu(name, "Remove");
      expect(unavailable(remove)).toBe(true);
      expect(accessibleDescription(remove)).toBe(
        `In use by ${users}: remove or change those first.`,
      );
      await press("Escape");
    }
    // The top of the chain goes, as one undo step.
    await click(await menu("Revenue last week", "Remove"));
    expect(bodyRows("Measures of the model")).toHaveLength(4);
  });

  it("asks when dashboards read it, naming them; Cancel keeps it", async () => {
    stubApi({ impact: impact(["Sales overview"]) });
    await openEditor(draft(model([revenue, orders]), { publishedVersion: 2 }));
    await click(await menu("Orders", "Remove"));
    await settle(40);
    const question = byRole("alertdialog", "Remove Orders?");
    expect(question.textContent).toContain("Sales overview");
    await click(byRole("button", "Cancel", question));
    await settle(40);
    expect(bodyRows("Measures of the model")).toHaveLength(2);
    await click(await menu("Orders", "Remove"));
    await settle(40);
    await click(byRole("button", "Remove measure"));
    await settle(40);
    expect(bodyRows("Measures of the model")).toHaveLength(1);
  });

  it("says it is checking while it reads the impact, and takes one Remove at a time", async () => {
    const calls = stubApi({ impact: impact([]) });
    const answer = globalThis.fetch;
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (String(url).includes("/impact")) await held;
      return answer(url, init);
    });
    await openEditor(draft(model([revenue, orders]), { publishedVersion: 2 }));
    await click(await menu("Orders", "Remove"));
    const row = bodyRows("Measures of the model")[1]!;
    expect(byRole("status", undefined, row).textContent).toBe(
      "Checking which dashboards read this measure…",
    );
    // A second Remove while it reads does nothing.
    const again = await menu("Revenue", "Remove");
    expect(unavailable(again)).toBe(true);
    // And says why (#1213).
    expect(accessibleDescription(again)).toBe(
      "Wait until the check for Orders is done.",
    );
    await press("Escape");
    release();
    await settle(60);
    expect(calls.filter((c) => c.url.includes("/impact"))).toHaveLength(1);
    expect(bodyRows("Measures of the model")).toHaveLength(1);
    expect(queryByRole("status", undefined, table())).toBeNull();
  });

  it("goes at once when nothing reads it", async () => {
    await open([revenue, orders]);
    await click(await menu("Orders", "Remove"));
    await settle(40);
    expect(queryByRole("alertdialog")).toBeNull();
    expect(bodyRows("Measures of the model")).toHaveLength(1);
  });
});

describe("Save, Preview and Publish stop at a measure that cannot be sent", () => {
  it("Save opens a window that is too long, its length marked and focused, and sends nothing", async () => {
    const calls = stubApi();
    await openEditor(
      draft(
        model([revenue, { ...rolling, window: { unit: "day", length: 400 } }]),
      ),
    );
    await click(byRole("tab", /^Tables/));
    await typeInto(byRole("textbox", "Model name"), "Sales model 2");
    await click(headerButton(/^Save draft$/));
    await settle(60);
    expect(writes(calls)).toHaveLength(0);
    // Behind the flyout (hidden from assistive technology while it is open).
    expect(
      document.querySelector(
        '[aria-label="Parts of the model"] [aria-selected="true"]',
      )?.textContent,
    ).toMatch(/^Measures/);
    expect(accessibleName(flyout())).toBe("Revenue 7 days");
    const length = byRole("spinbutton", "Window length", flyout());
    expect(length.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(length);
  });

  it("Preview opens a column that does not fit; Save does not stop at it", async () => {
    const calls = stubApi();
    const textSum = {
      ...revenue,
      aggregate: { ...revenue.aggregate, fieldId: "app" },
    };
    await openEditor(draft(model([textSum, orders])));
    await click(byRole("button", "Preview", byRole("group", "Preview")));
    await settle(60);
    expect(calls.filter((c) => c.url.endsWith("/preview"))).toHaveLength(0);
    const column = byRole("combobox", "Column", flyout());
    expect(column.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(column)).toBe(
      "App does not fit Sum. Choose another column or aggregation.",
    );
    expect(document.activeElement).toBe(column);
    await click(byRole("button", "Cancel", flyout()));
    await settle(40);
    await typeInto(byRole("textbox", "Model name"), "Sales model 2");
    await click(headerButton(/^Save draft$/));
    await settle(60);
    expect(writes(calls)).toHaveLength(1);
  });
});

describe("the model opens on", () => {
  it("Tables for a model without measures, Measures for one with", async () => {
    stubApi();
    await openEditor(null);
    expect(byRole("tab", /^Tables/).getAttribute("aria-selected")).toBe("true");
    await openEditor(draft(model([revenue])));
    expect(byRole("tab", /^Measures/).getAttribute("aria-selected")).toBe(
      "true",
    );
  });

  it("the first tab with something to fix", async () => {
    stubApi();
    await openEditor(
      draft(
        model([revenue], {
          dimensions: [
            { id: "x", name: "X", datasetId: "sales", fieldId: "gone" },
          ],
        }),
      ),
    );
    expect(byRole("tab", /^Dimensions/).getAttribute("aria-selected")).toBe(
      "true",
    );
  });

  it("a `?tab=` link before all that, taken out of the URL", async () => {
    stubApi();
    window.history.replaceState(
      null,
      "",
      "/workspaces/workspace/data?model=m&tab=relationships",
    );
    await openEditor(draft(model([revenue])));
    expect(byRole("tab", /^Relationships/).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(window.location.search).toBe("?model=m");
    window.history.replaceState(
      null,
      "",
      "/workspaces/workspace/data?model=m&tab=nonsense",
    );
    await openEditor(draft(model([revenue])));
    expect(byRole("tab", /^Measures/).getAttribute("aria-selected")).toBe(
      "true",
    );
    window.history.replaceState(null, "", "/");
  });
});

// Unused imports kept honest for the kit.
void sales;
void apps;
void source;
