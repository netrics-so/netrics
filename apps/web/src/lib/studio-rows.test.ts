import { describe, expect, it } from "vitest";
import type { PublishedModelCatalog } from "@netrics/contracts";
import { dashboardWidgetInputSchema } from "@netrics/contracts";
import type { RowsWidgetBinding } from "@netrics/domain";

import { convertWidget } from "./studio-inspector";
import { newWidget } from "./studio-new-widget";
import {
  moveColumn,
  personalColumnNames,
  rowsBindingAfterEdit,
  rowsBindingForModel,
  rowsBindingForTable,
  rowsColumnsEdit,
  nextColumnField,
  rowsBindingReads,
  rowsConsent,
  rowsSourceFields,
  startingRowsLimit,
} from "./studio-rows";
import type { BindableTable } from "./studio-tables";

// The rows widget's Studio logic (#948, R2): the columns a source offers
// (personal ones marked), new bindings, the confirmation before a personal
// column shows on screens, and the saved field types an edit keeps.

const TABLE = "00000000-0000-4000-8000-0000000000aa";
const MODEL = "00000000-0000-4000-8000-000000000010";
const customers: BindableTable = {
  id: TABLE,
  name: "Customers",
  kind: "manual",
  fields: [
    { id: "id", name: "ID", type: "string", nullable: false },
    {
      id: "email",
      name: "Email",
      type: "string",
      nullable: true,
      classification: "personal",
    },
    { id: "name", name: "Name", type: "string", nullable: false },
    {
      id: "amount",
      name: "Amount",
      type: "decimal",
      nullable: false,
      unit: "currency",
      currencyField: "cur",
    },
    { id: "cur", name: "Currency", type: "string", nullable: false },
    { id: "raw", name: "Raw", type: "json", nullable: true },
  ],
  generationId: null,
  rowCount: 3,
  schemaVersion: 1,
  aggregated: false,
  expiresAt: null,
  connectionId: null,
};
const models: PublishedModelCatalog["models"] = [
  {
    modelId: MODEL,
    modelName: "Sales",
    measures: [{ id: "revenue", name: "Revenue" }],
    dimensions: [
      {
        id: "buyer",
        name: "Buyer email",
        type: "string",
        datasetId: TABLE,
        fieldId: "email",
      },
      // Nothing tells its classification: unknown, it asks.
      { id: "country", name: "Country", type: "string" },
      // Its label field is personal now (#948 review).
      {
        id: "customer",
        name: "Customer",
        type: "string",
        datasetId: TABLE,
        fieldId: "id",
        displayedFieldIds: ["id", "email"],
        personal: false,
      },
      // Personal as published, whatever the table says now.
      {
        id: "phone",
        name: "Phone",
        type: "string",
        datasetId: TABLE,
        fieldId: "name",
        displayedFieldIds: ["name"],
        personal: true,
      },
      // Not personal as published; its table is not one the Studio lists.
      {
        id: "region",
        name: "Region",
        type: "string",
        datasetId: "00000000-0000-4000-8000-0000000000ee",
        fieldId: "region",
        displayedFieldIds: ["region"],
        personal: false,
      },
    ],
  },
];
const fields = rowsSourceFields({ table: { ref: TABLE } }, [customers], models);
const binding = (
  patch: Partial<RowsWidgetBinding> = {},
): RowsWidgetBinding => ({
  source: { table: { ref: TABLE } },
  columns: [{ id: "id" }, { id: "name" }],
  sort: { columnId: "id", direction: "asc" },
  limit: 10,
  exclusions: [],
  ...patch,
});

describe("the columns a rows widget's source offers", () => {
  it("lists a table's fields but JSON, the personal ones marked", () => {
    expect(fields.map((field) => field.id)).toEqual([
      "id",
      "email",
      "name",
      "amount",
      "cur",
    ]);
    expect(fields.filter((field) => field.personal).map((f) => f.id)).toEqual([
      "email",
    ]);
  });

  it("marks a model's dimension personal by every field it shows, as published or now", () => {
    const dimensions = rowsSourceFields(
      { modelId: MODEL },
      [customers],
      models,
    );
    expect(
      dimensions.map(({ id, personal, unknown }) => ({
        id,
        personal,
        unknown,
      })),
    ).toEqual([
      { id: "buyer", personal: true, unknown: undefined },
      { id: "country", personal: false, unknown: true },
      { id: "customer", personal: true, unknown: undefined },
      { id: "phone", personal: true, unknown: undefined },
      { id: "region", personal: false, unknown: undefined },
    ]);
  });

  it("names the personal columns by their headings", () => {
    expect(
      personalColumnNames(
        [{ id: "email", label: "Contact" }, { id: "name" }],
        fields,
      ),
    ).toEqual(["Contact"]);
  });
});

describe("a new rows widget", () => {
  it("starts on a table's first three fields that are not personal", () => {
    const made = rowsBindingForTable(customers, [], models)!;
    expect(made.binding).toEqual({
      source: { table: { ref: TABLE } },
      columns: [{ id: "id" }, { id: "name" }, { id: "amount" }],
      sort: { columnId: "id", direction: "asc" },
      // As many rows as fit its default size (owner decision, #948 review).
      limit: 4,
      exclusions: [],
    });
    expect(startingRowsLimit()).toBe(4);
    expect(made.binding.allowPersonal).toBeUndefined();
  });

  it("proposes a table mapping for a filter on the same field", () => {
    const filter = {
      id: "buyer",
      name: "Buyer",
      type: "string" as const,
      mode: "values" as const,
      mappings: [{ modelId: MODEL, dimensionId: "buyer" }],
      defaultValue: null,
    };
    const made = rowsBindingForTable(customers, [filter], models)!;
    expect(made.filters[0]!.mappings).toContainEqual({
      table: TABLE,
      fieldId: "email",
    });
  });

  it("starts on a model's dimensions that are not personal", () => {
    // Neither personal nor unknown: only the region.
    expect(
      rowsBindingForModel(models[0]!, [customers], models)!.columns,
    ).toEqual([{ id: "region" }]);
  });

  it("is offered in the add menu, on a table first, in a shape the API accepts", () => {
    const made = newWidget("rows", {
      models,
      tables: [customers],
      metrics: [],
      imageIds: [],
      locale: "en",
    });
    expect("widget" in made).toBe(true);
    if (!("widget" in made)) return;
    expect(made.widget).toMatchObject({
      type: "rows",
      binding: { source: { table: { ref: TABLE } } },
    });
    expect(() =>
      dashboardWidgetInputSchema.parse({
        ...made.widget,
        id: "00000000-0000-4000-8000-000000000060",
        x: 0,
        y: 0,
        w: 6,
        h: 4,
      }),
    ).not.toThrow();
    // Without a table or model there is nothing to show.
    expect(
      newWidget("rows", { metrics: [], imageIds: [], locale: "en" }),
    ).toEqual({ reason: expect.stringMatching(/add a table/i) });
  });
});

describe("the personal confirmation (owner decision on #948)", () => {
  it("asks before a personal column is shown, naming it", () => {
    const edit = rowsColumnsEdit(
      binding(),
      [{ id: "email" }, { id: "name" }],
      fields,
      ["email"],
    );
    expect(edit.confirm).toEqual(["Email"]);
    // Confirmed, the binding records it.
    expect(edit.binding.allowPersonal).toBe(true);
  });

  it("does not ask for columns that are not personal", () => {
    const edit = rowsColumnsEdit(binding(), [{ id: "amount" }], fields);
    expect(edit.confirm).toBeNull();
    expect(edit.binding.allowPersonal).toBeUndefined();
    // The sort follows a column the widget still has.
    expect(edit.binding.sort).toEqual({ columnId: "amount", direction: "asc" });
  });

  it("asks again for another personal column, and drops the confirmation with the last", () => {
    const confirmed = binding({
      columns: [{ id: "email" }],
      sort: { columnId: "email", direction: "desc" },
      allowPersonal: true,
    });
    // Moving or relabelling what was confirmed does not ask.
    expect(
      rowsColumnsEdit(
        confirmed,
        [{ id: "name" }, { id: "email", label: "Contact" }],
        fields,
      ).confirm,
    ).toBeNull();
    const extended = { ...fields[0]!, id: "id", personal: true };
    expect(
      rowsColumnsEdit(
        confirmed,
        [{ id: "email" }, { id: "id" }],
        [extended, ...fields.slice(1)],
      ).confirm,
    ).toEqual(["Email", "ID"]);
    const without = rowsColumnsEdit(confirmed, [{ id: "name" }], fields);
    expect(without.confirm).toBeNull();
    expect(without.binding.allowPersonal).toBeUndefined();
  });
});

describe("a rows binding after an edit", () => {
  it("drops the saved types of fields chosen again or no longer shown", () => {
    const saved = binding({
      columns: [{ id: "id" }, { id: "amount" }],
      fieldTypes: { id: "string", amount: "decimal", cur: "string" },
    });
    expect(
      rowsBindingAfterEdit(saved, { ...saved, columns: [{ id: "id" }] }, fields)
        .fieldTypes,
    ).toEqual({ id: "string" });
    expect(
      rowsBindingAfterEdit(saved, saved, fields, ["id"]).fieldTypes,
    ).toEqual({ amount: "decimal", cur: "string" });
    // Unrelated edits keep every type.
    expect(
      rowsBindingAfterEdit(saved, { ...saved, limit: 5 }, fields).fieldTypes,
    ).toEqual(saved.fieldTypes);
  });

  it("moves columns within bounds", () => {
    const columns = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(moveColumn(columns, 1, -1).map((c) => c.id)).toEqual([
      "b",
      "a",
      "c",
    ]);
    expect(moveColumn(columns, 2, 1)).toEqual(columns);
  });
});

describe("review of #1021", () => {
  const dimensions = rowsSourceFields({ modelId: MODEL }, [customers], models);
  const onModel = binding({
    source: { modelId: MODEL },
    columns: [{ id: "region" }],
    sort: { columnId: "region", direction: "asc" },
  });

  it("asks for a model column whose label is personal, or whose classification is unknown", () => {
    expect(
      rowsColumnsEdit(
        onModel,
        [{ id: "region" }, { id: "customer" }],
        dimensions,
      ).confirm,
    ).toEqual(["Customer"]);
    expect(
      rowsColumnsEdit(
        onModel,
        [{ id: "region" }, { id: "country" }],
        dimensions,
      ).confirm,
    ).toEqual(["Country"]);
  });

  it("names a newly added personal column, also after another was confirmed", () => {
    const confirmed = {
      ...onModel,
      columns: [{ id: "phone" }],
      allowPersonal: true,
    };
    expect(
      rowsColumnsEdit(
        confirmed,
        [{ id: "phone" }, { id: "customer" }],
        dimensions,
      ).confirm,
    ).toEqual(["Phone", "Customer"]);
  });

  it("checks the confirmation against another version's fields", () => {
    const before = rowsSourceFields(
      { table: { ref: TABLE } },
      [customers],
      models,
    );
    const shown = binding({ columns: [{ id: "id" }, { id: "name" }] });
    // In the version switched to, "name" is personal: ask, naming it.
    const after = before.map((field) =>
      field.id === "name" ? { ...field, personal: true } : field,
    );
    expect(rowsConsent(shown, before, shown.columns, after)).toEqual({
      confirm: ["Name"],
      allowPersonal: true,
    });
    // Switching back where nothing is personal drops the confirmation.
    expect(
      rowsConsent(
        { ...shown, allowPersonal: true },
        after,
        shown.columns,
        before,
      ),
    ).toEqual({ confirm: null, allowPersonal: false });
    // The same personal column in both: confirmed once is enough.
    expect(
      rowsConsent(
        { ...shown, allowPersonal: true },
        after,
        shown.columns,
        after,
      ),
    ).toEqual({ confirm: null, allowPersonal: true });
  });

  it("adds an unused field that needs no confirmation first, then a personal one", () => {
    expect(nextColumnField(binding(), fields)?.id).toBe("amount");
    expect(
      nextColumnField(
        binding({
          columns: [
            { id: "id" },
            { id: "name" },
            { id: "amount" },
            { id: "cur" },
          ],
        }),
        fields,
      )?.id,
    ).toBe("email");
    expect(
      nextColumnField(
        binding({
          columns: fields.map((field) => ({ id: field.id })),
        }),
        fields,
      ),
    ).toBeUndefined();
  });

  it("drops the saved types of every read an edit removes: columns, filter, currencies", () => {
    const filter = {
      kind: "call" as const,
      fn: "gt" as const,
      args: [
        { kind: "field" as const, fieldId: "amount" },
        { kind: "literal" as const, type: "decimal" as const, value: "5" },
      ],
    };
    const saved = binding({
      columns: [{ id: "id" }],
      filter,
      fieldTypes: { id: "string", amount: "decimal", cur: "string" },
    });
    expect([...rowsBindingReads(saved, fields)].sort()).toEqual([
      "amount",
      "cur",
      "id",
    ]);
    // Without its filter the amount and its currency are read no more.
    const { filter: _filter, ...unfiltered } = saved;
    expect(rowsBindingAfterEdit(saved, unfiltered, fields).fieldTypes).toEqual({
      id: "string",
    });
  });

  it("stops at the first usable source", () => {
    const json = {
      ...customers,
      id: "00000000-0000-4000-8000-0000000000a1",
      name: "Raw",
      fields: [customers.fields.at(-1)!],
    };
    // A source after the first usable one is never read.
    const unread = {
      ...customers,
      id: "00000000-0000-4000-8000-0000000000a2",
      get fields(): BindableTable["fields"] {
        throw new Error("read a source after the first usable one");
      },
    };
    const made = newWidget("rows", {
      // A table of personal fields only never starts a new widget.
      tables: [
        json,
        {
          ...customers,
          id: "00000000-0000-4000-8000-0000000000a3",
          fields: [customers.fields[1]!],
        },
        customers,
        unread,
      ],
      models,
      metrics: [],
      imageIds: [],
      locale: "en",
    });
    expect(
      "widget" in made &&
        made.widget.type === "rows" &&
        made.widget.binding.source,
    ).toEqual({
      table: { ref: TABLE },
    });
  });

  it("brings a type change's proposed filter mappings along", () => {
    const filter = {
      id: "buyer",
      name: "Buyer",
      type: "string" as const,
      mode: "values" as const,
      mappings: [{ modelId: MODEL, dimensionId: "buyer" }],
      defaultValue: null,
    };
    const made = convertWidget(
      {
        type: "text",
        id: "00000000-0000-4000-8000-000000000070",
        x: 0,
        y: 0,
        w: 6,
        h: 4,
        title: null,
        text: "Hello",
        options: { size: "body", align: "start" },
      },
      "rows",
      {
        models,
        tables: [customers],
        filters: [filter],
        metrics: [],
        imageIds: [],
        locale: "en",
      },
    );
    expect("filters" in made && made.filters?.[0]!.mappings).toContainEqual({
      table: TABLE,
      fieldId: "email",
    });
  });
});
