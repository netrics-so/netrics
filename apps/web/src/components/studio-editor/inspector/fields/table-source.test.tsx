// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import type { StudioAction } from "@/lib/studio-document";
import { mountI18n } from "@/lib/i18n/test-render";
import { click } from "@/test/interact";
import { allByRole, byRole, hasText, queryByRole } from "@/test/roles";

import {
  choicesOf,
  connections,
  DATASET,
  PREPARED,
  tableFieldsUi,
  tableModels as models,
  tables,
  tableWidget as widget,
} from "./measure-fixtures";
import { MeasureSourceField } from "./measure-source";

// Moved from table-measure-fields.test.tsx (web UI redesign, stage 5,
// Task 15): the source picker and the table's pin, read by role.

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

async function picker(
  current: { modelId: string } | { table: { ref: string } } = {
    table: { ref: DATASET },
  },
  locale: "en" | "de" = "en",
  chosen: string[] = [],
) {
  mounted = await mountI18n(
    <MeasureSourceField
      current={current}
      models={models}
      tables={tables}
      connections={connections}
      tablesFailed={false}
      onModel={(model) => chosen.push(`model:${model.modelId}`)}
      onTable={(table) => chosen.push(`table:${table.id}`)}
    />,
    locale,
  );
  return byRole("combobox", locale === "de" ? "Quelle" : "Source");
}

describe("the widget source picker (#947)", () => {
  it("models and tables are grouped, each with its mark", async () => {
    const choices = await choicesOf(await picker());
    expect(
      choices.map(({ name, group, description }) => [name, group, description]),
    ).toEqual([
      ["Sales", "Models", ""],
      // Connector data, manual tables, then preparations, each by name.
      ["Events", "Tables", "Too many rows to read directly"],
      ["Orders", "Tables", "Shop EU"],
      ["Targets", "Tables", "Manual table"],
      ["Teams", "Tables", "Preparation output"],
    ]);
    // A connection's table shows its connector's logo; a model or a table
    // of its own the initials of its name.
    expect(choices.map((choice) => choice.mark)).toEqual([
      "S",
      "logo",
      "logo",
      "T",
      "T",
    ]);
    // The bound table is chosen; refs are matched case-insensitively.
    expect(choices.find((choice) => choice.selected)?.name).toBe("Orders");
    await mounted!.unmount();
    const upper = await picker({ table: { ref: DATASET.toUpperCase() } });
    expect(upper.textContent).toContain("Orders");
  });

  it("lists a table over the row budget disabled, and says why", async () => {
    const source = await picker();
    const events = (await choicesOf(source)).find(
      (choice) => choice.name === "Events",
    )!;
    expect(events.disabled).toBe(true);
    expect(
      hasText(
        "Tables with more rows than a query may read cannot be shown directly. Prepare a smaller table first.",
      ),
    ).toBe(true);
    await mounted!.unmount();
    const german = await picker(undefined, "de");
    expect(
      (await choicesOf(german)).find((choice) => choice.name === "Events")!
        .description,
    ).toBe("Zu viele Zeilen, um sie direkt zu lesen");
  });

  it("offers tables in a model-bound widget's picker too, and tells what was chosen", async () => {
    const chosen: string[] = [];
    const source = await picker({ modelId: models[0]!.modelId }, "en", chosen);
    expect(source.textContent).toContain("Sales");
    await click(source);
    await click(byRole("option", /Targets/));
    expect(chosen).toEqual([`table:${tables[2]!.id}`]);
  });

  it("keeps an unavailable table visible", async () => {
    const source = await picker({ table: { ref: "prepared:gone:out" } });
    expect(source.textContent).toContain("Table unavailable");
  });
});

describe("the chosen table (#947)", () => {
  it("shows the connection with its connector's logo", async () => {
    mounted = await mountI18n(tableFieldsUi(widget()));
    expect(hasText("Connection: Shop EU.")).toBe(true);
    expect(document.querySelector("img")).not.toBeNull();
    await mounted.unmount();
    mounted = await mountI18n(
      tableFieldsUi(
        widget({ table: { ref: tables[2]!.id }, values: [{ op: "count" }] }),
      ),
    );
    expect(hasText("Manual table.")).toBe(true);
  });

  it("follows the latest published version unless one is pinned", async () => {
    mounted = await mountI18n(
      tableFieldsUi(
        widget({ table: { ref: PREPARED }, values: [{ op: "count" }] }),
      ),
    );
    const version = byRole("combobox", "Version");
    expect(version.textContent).toContain(
      "Follow latest published (now version 3)",
    );
    expect((await choicesOf(version)).map((choice) => choice.name)).toEqual([
      "Follow latest published (now version 3)",
      "Version 3, published Dec 2, 2026",
      "Version 1, published Nov 20, 2026",
    ]);
    await mounted.unmount();
    mounted = await mountI18n(
      tableFieldsUi(
        widget({
          table: { ref: PREPARED, version: 1 },
          values: [{ op: "count" }],
        }),
      ),
      "de",
    );
    expect(byRole("combobox", "Version").textContent).toContain(
      "Version 1, veröffentlicht am 20.11.2026",
    );
    await mounted.unmount();
    // Other tables have no versions.
    mounted = await mountI18n(tableFieldsUi(widget()));
    expect(queryByRole("combobox", "Version")).toBeNull();
  });

  it("pinning a version dispatches the pin", async () => {
    const actions: StudioAction[] = [];
    mounted = await mountI18n(
      tableFieldsUi(
        widget({ table: { ref: PREPARED }, values: [{ op: "count" }] }),
        { dispatch: (action) => actions.push(action) },
      ),
    );
    await click(byRole("combobox", "Version"));
    await click(byRole("option", /^Version 1,/));
    const last = actions.at(-1) as Extract<
      StudioAction,
      { type: "updateWidget" }
    >;
    expect((last.patch as { binding?: unknown }).binding).toMatchObject({
      table: { ref: PREPARED, version: 1 },
    });
  });
});

describe("review 2 of #1014", () => {
  const GONE = "prepared:00000000-0000-4000-8000-0000000000dd:gone";
  const version = (n: number, outputs: Record<string, string[]>) => ({
    version: n,
    createdAt: "2026-11-20T10:00:00.000Z",
    active: false,
    outputs: Object.fromEntries(
      Object.entries(outputs).map(([output, ids]) => [
        output,
        ids.map((field) => ({
          id: field,
          name: field.toUpperCase(),
          type: "number" as const,
          nullable: false,
        })),
      ]),
    ),
  });
  const pinnedTo = (
    ref: string,
    pinned: number,
    versions: ReturnType<typeof version>[],
    locale: "en" | "de" = "en",
  ) =>
    mountI18n(
      tableFieldsUi(
        widget({ table: { ref, version: pinned }, values: [{ op: "count" }] }),
        { versions },
      ),
      locale,
    );

  it("keeps a pinned output a later version removed editable", async () => {
    // Version 2 removed the output: the catalogue lists it nowhere.
    mounted = await pinnedTo(GONE, 1, [
      version(2, { kept: ["team"] }),
      version(1, { gone: ["amount"], kept: ["team"] }),
    ]);
    expect(
      (await choicesOf(byRole("combobox", "Field"))).map((c) => c.name),
    ).toEqual(["Rows", "AMOUNT"]);
    const choices = await choicesOf(byRole("combobox", "Version"));
    expect(choices.map((choice) => choice.name)).toEqual([
      "Follow latest published (the latest version no longer has this table)",
      "Version 1, published Nov 20, 2026",
    ]);
    expect(choices[0]!.disabled).toBe(true);
  });

  it("never falls back to the latest fields for an unresolved pin", async () => {
    // Version 5 is not among the published ones.
    mounted = await pinnedTo(PREPARED, 5, [version(3, { kept: ["team"] })]);
    // The Data fields and the View (Style tab) both say why, each with
    // Try again; nothing that reads the fields is offered.
    expect(allByRole("alert").map((alert) => alert.textContent)).toEqual([
      "The fields of version 5 could not be loaded. Try again, or choose another version.",
      "The fields of version 5 could not be loaded. Try again, or choose another version.",
    ]);
    expect(allByRole("button", "Try again")).toHaveLength(2);
    expect(queryByRole("combobox", "Field")).toBeNull();
    expect(hasText("Group by")).toBe(false);
    // No View either: the line's rule reads the fields.
    expect(queryByRole("radiogroup", "View")).toBeNull();
    await mounted.unmount();
    mounted = await pinnedTo(
      PREPARED,
      5,
      [version(3, { kept: ["team"] })],
      "de",
    );
    expect(allByRole("alert")[0]!.textContent).toContain(
      "Die Felder von Version 5 konnten nicht geladen werden.",
    );
  });

  it("offers a line chart only for a table with a date or timestamp", async () => {
    // Targets has no date.
    mounted = await mountI18n(
      tableFieldsUi(
        widget({
          table: { ref: tables[2]!.id },
          values: [{ op: "sum", fieldId: "goal" }],
        }),
      ),
    );
    const disabled = (radio: HTMLElement) =>
      radio.getAttribute("aria-disabled") === "true" ||
      radio.hasAttribute("data-disabled");
    expect(disabled(byRole("radio", "Line"))).toBe(true);
    await mounted.unmount();
    mounted = await mountI18n(tableFieldsUi(widget()));
    expect(disabled(byRole("radio", "Line"))).toBe(false);
    expect(
      allByRole("radio", undefined, byRole("radiogroup", "View")),
    ).toHaveLength(4);
  });
});
