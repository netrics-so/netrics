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
  columnPersonalFields,
  rowsRefusalConsent,
  addColumnField,
  keyedSequence,
  refusedRowsWidget,
  rememberRowsAttribution,
  rowsAttribution,
  rowsFieldColumns,
  replaceColumnField,
  requestSequence,
  rowsApplyColumns,
  rowsSourceFields,
  startingRowsLimit,
  withPersonalFields,
} from "./studio-rows";
import {
  addedMappings,
  withAddedMappings,
  type BindableTable,
} from "./studio-tables";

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
        personalFieldIds: ["name"],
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
    expect(made.binding.personalFields).toBeUndefined();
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

describe("consent per personal field (last review of #1021)", () => {
  const confirmed = binding({
    columns: [{ id: "email" }, { id: "id" }],
    sort: { columnId: "id", direction: "asc" },
    personalFields: ["email"],
  });

  it("asks for an unconfirmed personal field, naming its column, and confirms exactly it", () => {
    const edit = rowsColumnsEdit(
      binding(),
      [{ id: "email" }, { id: "name" }],
      fields,
      ["email"],
    );
    expect(edit.confirm).toEqual(["Email"]);
    expect(edit.binding.personalFields).toEqual(["email"]);
    // An amount shows its currency: that is the field confirmed.
    const amounts = rowsSourceFields(
      { table: { ref: TABLE } },
      [
        {
          ...customers,
          fields: customers.fields.map((field) =>
            field.id === "cur"
              ? { ...field, classification: "personal" }
              : field,
          ),
        },
      ],
      models,
    );
    const amount = rowsColumnsEdit(binding(), [{ id: "amount" }], amounts);
    expect(amount.confirm).toEqual(["Amount"]);
    expect(amount.binding.personalFields).toEqual(["cur"]);
  });

  it("names the union of the catalogue's and the server's columns, and adds only the missing fields", () => {
    // Email is confirmed; the server also names the ID.
    const consent = rowsConsent(confirmed, confirmed.columns, fields, {
      columns: ["email", "id"],
      fields: ["email", "id"],
    });
    expect(consent).toEqual({
      confirm: ["ID"],
      personalFields: ["email", "id"],
    });
    // Unconfirmed, both are named.
    expect(
      rowsConsent({}, confirmed.columns, fields, {
        columns: ["id"],
        fields: ["id"],
      }).confirm,
    ).toEqual(["Email", "ID"]);
  });

  it("keeps the confirmed fields across edits that show them, and drops a removed column's", () => {
    for (const patch of [
      { limit: 2 },
      { sort: { columnId: "email", direction: "desc" as const } },
      { columns: [{ id: "email", label: "Contact" }, { id: "id" }] },
    ])
      expect(
        rowsBindingAfterEdit(confirmed, { ...confirmed, ...patch }, fields)
          .personalFields,
      ).toEqual(["email"]);
    // Removing the email removes its confirmation.
    expect(
      rowsColumnsEdit(confirmed, [{ id: "id" }], fields).binding,
    ).not.toHaveProperty("personalFields");
  });

  it("asks again for a field confirmed once, then removed, then shown again", () => {
    // Confirm email, add name, remove email; name turns personal upstream.
    const added = rowsColumnsEdit(
      confirmed,
      [...confirmed.columns, { id: "name" }],
      fields,
    ).binding;
    const removed = rowsColumnsEdit(
      added,
      [{ id: "id" }, { id: "name" }],
      fields,
    ).binding;
    expect(removed.personalFields).toBeUndefined();
    expect(
      rowsColumnsEdit(removed, removed.columns, fields, [], {
        columns: ["name"],
        fields: ["name"],
      }).confirm,
    ).toEqual(["Name"]);
  });

  it("checks another version's fields without the old confirmation", () => {
    const after = fields.map((field) =>
      field.id === "name"
        ? { ...field, personal: true, personalFields: ["name"] }
        : field,
    );
    const shown = binding({ columns: [{ id: "id" }, { id: "name" }] });
    expect(rowsConsent({}, shown.columns, after)).toEqual({
      confirm: ["Name"],
      personalFields: ["name"],
    });
    expect(rowsConsent({}, shown.columns, fields)).toEqual({
      confirm: null,
      personalFields: [],
    });
  });

  it("applies a late answer to the binding as it is now, and only the latest answer", () => {
    const captured = binding();
    const now = {
      ...captured,
      limit: 2,
      sort: { columnId: "name", direction: "desc" as const },
    };
    const applied = rowsApplyColumns(
      now,
      (columns) => [...columns, { id: "amount" }],
      fields,
      ["amount"],
    );
    expect(applied!.binding).toMatchObject({
      limit: 2,
      sort: { columnId: "name", direction: "desc" },
      columns: [{ id: "id" }, { id: "name" }, { id: "amount" }],
    });
    const sequence = requestSequence();
    const first = sequence.next();
    const second = sequence.next();
    expect(sequence.isLatest(first)).toBe(false);
    expect(sequence.isLatest(second)).toBe(true);
  });

  it("drops saved types only for reads an edit removed, never for a mismatch alone", () => {
    const saved = binding({
      columns: [{ id: "old" }],
      sort: { columnId: "old", direction: "asc" },
      // A key the server records, whose type changed since: it stays, so
      // the server keeps reporting table_field_changed.
      fieldTypes: { old: "decimal", id: "integer" },
    });
    const repaired = rowsBindingAfterEdit(
      saved,
      { ...saved, columns: [{ id: "name" }] },
      fields,
      ["name"],
    );
    expect(repaired.fieldTypes).toEqual({ id: "integer" });
  });

  it("starts a new widget on a source of personal fields only, for the Studio to ask", () => {
    const personalOnly = {
      ...customers,
      id: "00000000-0000-4000-8000-0000000000a4",
      name: "Contacts",
      fields: [customers.fields[1]!],
    };
    const made = newWidget("rows", {
      tables: [personalOnly],
      models: [],
      metrics: [],
      imageIds: [],
      locale: "en",
    });
    expect(made).toMatchObject({
      widget: { binding: { columns: [{ id: "email" }] } },
    });
    // Unconfirmed until the Studio asks.
    expect(
      "widget" in made && made.widget.type === "rows" && made.widget.binding,
    ).not.toHaveProperty("personalFields");
    expect(withPersonalFields(binding(), [])).not.toHaveProperty(
      "personalFields",
    );
  });
});

describe("consent ids, server mapping and pending edits (last review of #1021)", () => {
  const CUSTOMERS = "00000000-0000-4000-8000-0000000000c1";
  const SUPPLIERS = "00000000-0000-4000-8000-0000000000c2";
  const joined: PublishedModelCatalog["models"] = [
    {
      modelId: MODEL,
      modelName: "Partners",
      measures: [],
      dimensions: [
        {
          id: "customer",
          name: "Customer",
          type: "string",
          datasetId: CUSTOMERS,
          fieldId: "email",
          displayedFieldIds: ["email"],
          personal: true,
          personalFieldIds: ["email"],
        },
        {
          id: "supplier",
          name: "Supplier",
          type: "string",
          datasetId: SUPPLIERS,
          fieldId: "email",
          displayedFieldIds: ["email"],
          personal: true,
          personalFieldIds: ["email"],
        },
        // An internal id shown by its personal email label.
        {
          id: "contact",
          name: "Contact",
          type: "string",
          datasetId: CUSTOMERS,
          fieldId: "id",
          displayedFieldIds: ["id", "email"],
          personal: true,
          personalFieldIds: ["email"],
        },
      ],
    },
  ];
  const dimensions = rowsSourceFields({ modelId: MODEL }, [], joined);
  const onModel = (patch: Partial<RowsWidgetBinding> = {}) =>
    binding({
      source: { modelId: MODEL },
      columns: [{ id: "customer" }],
      sort: { columnId: "customer", direction: "asc" },
      ...patch,
    });

  it("names a model's fields with their dataset, so one email never confirms another", () => {
    const confirmed = onModel({ personalFields: [`${CUSTOMERS}:email`] });
    const edit = rowsColumnsEdit(
      confirmed,
      [{ id: "customer" }, { id: "supplier" }],
      dimensions,
    );
    expect(edit.confirm).toEqual(["Supplier"]);
    expect(edit.binding.personalFields).toEqual([
      `${CUSTOMERS}:email`,
      `${SUPPLIERS}:email`,
    ]);
  });

  it("stores only the fields known to be personal, never every field of a flagged column", () => {
    const edit = rowsColumnsEdit(
      onModel({ columns: [], personalFields: [] }),
      [{ id: "contact" }],
      dimensions,
    );
    expect(edit.confirm).toEqual(["Contact"]);
    // The label's field, not the internal id.
    expect(edit.binding.personalFields).toEqual([`${CUSTOMERS}:email`]);
  });

  it("takes the fields the server names per column, also ones the catalogue does not know", () => {
    // Republished since the catalogue was read: the label is another field.
    const consent = rowsConsent({}, [{ id: "contact" }], dimensions, {
      checked: true,
      columns: ["contact"],
      fields: [`${CUSTOMERS}:contact_email`],
      byColumn: { contact: [`${CUSTOMERS}:contact_email`] },
    });
    expect(consent).toEqual({
      confirm: ["Contact"],
      personalFields: [`${CUSTOMERS}:email`, `${CUSTOMERS}:contact_email`],
    });
  });

  it("drops a pending replacement when its column moved away or was removed", () => {
    const current = binding({ columns: [{ id: "name" }, { id: "id" }] });
    const replace = replaceColumnField("id", "amount");
    // The column is still there, at another place: replaced in place.
    expect(rowsApplyColumns(current, replace, fields)?.binding.columns).toEqual(
      [{ id: "name" }, { id: "amount" }],
    );
    // Removed meanwhile: nothing to apply.
    expect(
      rowsApplyColumns(binding({ columns: [{ id: "name" }] }), replace, fields),
    ).toBeNull();
    // Added meanwhile: not twice.
    expect(
      rowsApplyColumns(current, addColumnField("name"), fields),
    ).toBeNull();
  });

  it("finds the widget a save refused, by id or by its place", () => {
    const rowsWidget = {
      type: "rows" as const,
      id: "00000000-0000-4000-8000-000000000099",
      x: 0,
      y: 0,
      w: 6,
      h: 4,
      title: null,
      options: {},
      binding: binding(),
    };
    const slides = [{ widgets: [rowsWidget] }];
    const details = {
      personalColumns: ["id"],
      personalFieldIds: ["id"],
      personalColumnFields: { id: ["id"] },
    };
    expect(
      refusedRowsWidget(slides, { ...details, widgetId: rowsWidget.id }),
    ).toMatchObject({
      widget: { id: rowsWidget.id },
      server: { checked: true, byColumn: { id: ["id"] } },
    });
    expect(
      refusedRowsWidget(slides, { ...details, slideIndex: 0, widgetIndex: 0 })
        ?.widget.id,
    ).toBe(rowsWidget.id);
    expect(
      refusedRowsWidget(slides, { slideIndex: 1, widgetIndex: 0 }),
    ).toBeNull();
  });
});

describe("final review of #1021", () => {
  const DS = "00000000-0000-4000-8000-0000000000d1";
  const partners: PublishedModelCatalog["models"] = [
    {
      modelId: MODEL,
      modelName: "Partners",
      measures: [],
      dimensions: [
        {
          id: "contact",
          name: "Contact",
          type: "string",
          datasetId: DS,
          fieldId: "id",
          displayedFieldIds: ["id"],
          personal: false,
          personalFieldIds: [],
        },
        {
          id: "region",
          name: "Region",
          type: "string",
          datasetId: DS,
          fieldId: "region",
          displayedFieldIds: ["region"],
          personal: false,
          personalFieldIds: [],
        },
      ],
    },
  ];
  const dims = rowsSourceFields({ modelId: MODEL }, [], partners);
  const start = binding({
    source: { modelId: MODEL },
    columns: [{ id: "region" }],
    sort: { columnId: "region", direction: "asc" },
  });
  // Republished since: the contact shows a personal label only the server
  // knows of.
  const server = {
    checked: true,
    columns: ["contact"],
    fields: [`${DS}:contact_email`],
    byColumn: { contact: [`${DS}:contact_email`] },
  };

  it("drops a server-named field with its column, and asks again when it comes back", () => {
    const added = rowsColumnsEdit(
      start,
      [{ id: "region" }, { id: "contact" }],
      dims,
      ["contact"],
      server,
    );
    expect(added.confirm).toEqual(["Contact"]);
    expect(added.binding.personalFields).toEqual([`${DS}:contact_email`]);
    const attribution = rowsFieldColumns(added.binding.columns, dims, server);
    const removed = rowsColumnsEdit(
      added.binding,
      [{ id: "region" }],
      dims,
      [],
      {},
      attribution,
    );
    expect(removed.binding).not.toHaveProperty("personalFields");
    expect(
      rowsColumnsEdit(
        removed.binding,
        [{ id: "region" }, { id: "contact" }],
        dims,
        ["contact"],
        server,
      ).confirm,
    ).toEqual(["Contact"]);
  });

  it("keeps a server-named field across edits of other columns, and the editor remembers whose it is", () => {
    const added = rowsColumnsEdit(
      start,
      [{ id: "region" }, { id: "contact" }],
      dims,
      ["contact"],
      server,
    ).binding;
    const widgetId = "00000000-0000-4000-8000-0000000000d9";
    rememberRowsAttribution(widgetId, added.columns, dims, server);
    expect(rowsAttribution(widgetId)).toEqual({
      [`${DS}:contact_email`]: "contact",
    });
    expect(
      rowsBindingAfterEdit(
        added,
        { ...added, columns: [{ id: "contact" }, { id: "region" }] },
        dims,
        [],
        rowsAttribution(widgetId),
      ).personalFields,
    ).toEqual([`${DS}:contact_email`]);
    // A confirmation no remaining column can be told to show goes.
    expect(
      rowsBindingAfterEdit(
        added,
        { ...added, columns: [{ id: "contact" }] },
        dims,
      ).personalFields,
    ).toBeUndefined();
  });

  it("supersedes only an edit of the same column, and nothing once closed", () => {
    const sequence = keyedSequence();
    const name = sequence.next("column:name");
    const email = sequence.next("column:email");
    expect(sequence.isLatest("column:name", name)).toBe(true);
    expect(sequence.isLatest("column:email", email)).toBe(true);
    const newer = sequence.next("column:name");
    expect(sequence.isLatest("column:name", name)).toBe(false);
    expect(sequence.isLatest("column:name", newer)).toBe(true);
    sequence.close();
    expect(sequence.isLatest("column:email", email)).toBe(false);
  });

  it("adds proposed mappings to the filters as they are, not as they were", () => {
    const team = {
      id: "team",
      name: "Team",
      type: "string" as const,
      mode: "values" as const,
      mappings: [] as { table: string; fieldId: string }[],
      defaultValue: null,
    };
    const proposed = [
      { ...team, mappings: [{ table: TABLE, fieldId: "team" }] },
    ];
    const added = addedMappings([team], proposed);
    expect(added).toMatchObject([
      { filterId: "team", mapping: { table: TABLE, fieldId: "team" } },
    ]);
    // Meanwhile a filter was added and the team renamed: both stay.
    const now = [
      { ...team, name: "Squad" },
      { ...team, id: "region" },
    ];
    expect(withAddedMappings(now, added)).toEqual([
      { ...team, name: "Squad", mappings: [{ table: TABLE, fieldId: "team" }] },
      { ...team, id: "region" },
    ]);
  });

  it("finds the slide of the widget a save refused", () => {
    const rowsWidget = {
      type: "rows" as const,
      id: "00000000-0000-4000-8000-0000000000da",
      x: 0,
      y: 0,
      w: 6,
      h: 4,
      title: null,
      options: {},
      binding: binding(),
    };
    expect(
      refusedRowsWidget(
        [
          { id: "slide-1", widgets: [] },
          { id: "slide-2", widgets: [rowsWidget] },
        ],
        { widgetId: rowsWidget.id },
      )?.slideId,
    ).toBe("slide-2");
  });
});

describe("follow-ups of #1021 (#1022)", () => {
  type Mapping =
    | { table: string; fieldId: string }
    | { modelId: string; dimensionId: string };
  const team = (patch: { [key: string]: unknown } = {}) => ({
    id: "team",
    name: "Team",
    type: "string" as const,
    mode: "values" as const,
    mappings: [{ modelId: MODEL, dimensionId: "team" }] as Mapping[],
    defaultValue: null,
    ...patch,
  });
  const proposal = () =>
    addedMappings(
      [team()],
      [
        team({
          mappings: [
            { modelId: MODEL, dimensionId: "team" },
            { table: TABLE, fieldId: "team" },
          ],
        }),
      ],
    );

  it("drops a delayed mapping when its filter's type or model dimension changed", () => {
    const added = proposal();
    expect(added).toMatchObject([
      { filterId: "team", mapping: { table: TABLE, fieldId: "team" } },
    ]);
    // Renamed meanwhile: the proposal still follows, it is added.
    expect(withAddedMappings([team({ name: "Squad" })], added)).toEqual([
      team({
        name: "Squad",
        mappings: [
          { modelId: MODEL, dimensionId: "team" },
          { table: TABLE, fieldId: "team" },
        ],
      }),
    ]);
    // Another type: the field matched the old one, nothing is added.
    const typed = team({ type: "integer" });
    expect(withAddedMappings([typed], added)).toEqual([typed]);
    // Another model dimension: the match was made from the old one.
    const moved = team({
      mappings: [{ modelId: MODEL, dimensionId: "squad" }],
    });
    expect(withAddedMappings([moved], added)).toEqual([moved]);
  });

  it("attributes refused fields only to the columns the server names them for", () => {
    // The amount shows its currency in the catalogue; the server names the
    // currency for another column only.
    const amount = { id: "amount" };
    expect(
      columnPersonalFields(amount, fields, {
        checked: true,
        columns: ["cur"],
        fields: ["cur"],
        byColumn: { cur: ["cur"] },
      }),
    ).toEqual([]);
    // Without a per-column answer, the catalogue's displayed fields say.
    expect(
      columnPersonalFields(amount, fields, {
        checked: true,
        columns: ["amount"],
        fields: ["cur"],
      }),
    ).toEqual(["cur"]);
    // Pinned: the latest listing's currency field attributes nothing.
    const pinned = rowsRefusalConsent(
      {
        binding: binding({
          source: { table: { ref: TABLE, version: 2 } },
          columns: [{ id: "amount" }, { id: "name" }],
          sort: { columnId: "name", direction: "asc" },
        }),
      },
      [customers],
      models,
      { checked: true, columns: ["name"], fields: ["cur", "name"] },
    );
    expect(pinned.personalFields).toEqual(["cur", "name"]);
    expect(pinned.confirm).toEqual(["Name"]);
  });

  it("asks for a pinned version's refused fields as the server names them", () => {
    // The latest output classifies the email personal; the pinned version
    // does not, and the server names only the name.
    const pinned = {
      binding: binding({
        source: { table: { ref: TABLE, version: 2 } },
        columns: [{ id: "email" }, { id: "name" }],
      }),
    };
    const consent = rowsRefusalConsent(pinned, [customers], models, {
      checked: true,
      columns: ["name"],
      fields: ["name"],
      byColumn: { name: ["name"] },
    });
    expect(consent.personalFields).toEqual(["name"]);
    expect(consent.confirm).toEqual(["Name"]);
    // The latest version: the catalogue counts too.
    const latest = rowsRefusalConsent(
      { binding: { ...pinned.binding, source: { table: { ref: TABLE } } } },
      [customers],
      models,
      { checked: true, columns: ["name"], fields: ["name"] },
    );
    expect(latest.personalFields).toEqual(["email", "name"]);
  });
});
