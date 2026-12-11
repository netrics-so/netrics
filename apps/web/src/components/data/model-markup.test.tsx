// @vitest-environment jsdom
/**
 * Characterisation of the model editor (stage 2, Task 29): its markup,
 * taken from the code before it was split into `model/`, must stay exactly
 * the same after the split. The stored strings are in `__snapshots__/`.
 * Deleted in Task 30, which changes the markup on purpose.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SemanticModelDefinition } from "@netrics/domain";
import type { DataSource, ModelDraft, ModelResult } from "@/lib/data-api";
import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { click, settle } from "@/test/interact";
import { byRole } from "@/test/roles";
import { ModelEditor, PreviewScopeHint } from "./model-editor";

const source = (
  id: string,
  name: string,
  fields: DataSource["fields"],
): DataSource => ({
  id,
  name,
  kind: "source",
  fields,
  generationId: null,
  rowCount: null,
  schemaVersion: 1,
  aggregated: false,
  expiresAt: null,
  connectionId: null,
});
const sources = [
  source("sales", "Sales", [
    { id: "date", name: "Date", type: "date", nullable: false },
    { id: "at", name: "Ordered at", type: "timestamp", nullable: false },
    { id: "store", name: "Store", type: "string", nullable: false },
    { id: "amount", name: "Amount", type: "decimal", nullable: true },
  ]),
  source("stores", "Stores", [
    { id: "code", name: "Code", type: "string", nullable: false },
    { id: "label", name: "Label", type: "string", nullable: true },
    { id: "area", name: "Area", type: "decimal", nullable: true },
  ]),
];

/** Two tables with a relationship, dimensions and every kind of measure. */
const related: SemanticModelDefinition = {
  version: 1,
  datasets: ["sales", "stores"],
  relationships: [
    {
      id: "sales-stores",
      from: { datasetId: "sales", fieldId: "store" },
      to: { datasetId: "stores", fieldId: "code" },
      cardinality: "many_to_one",
    },
  ],
  dimensions: [
    {
      id: "store",
      name: "Store",
      datasetId: "stores",
      fieldId: "code",
      labelFieldId: "label",
    },
    {
      id: "day",
      name: "Reporting day",
      datasetId: "sales",
      fieldId: "date",
      timeAlignment: "reporting_date",
    },
    { id: "unnamed", name: "", datasetId: "sales", fieldId: "at" },
  ],
  measures: [
    {
      id: "revenue",
      name: "Revenue",
      kind: "aggregate",
      datasetId: "sales",
      requiredDimensions: ["store"],
      format: { kind: "currency", currency: "EUR" },
      aggregate: {
        id: "revenue",
        name: "Revenue",
        op: "sum",
        fieldId: "amount",
        filter: {
          kind: "call",
          fn: "gt",
          args: [
            { kind: "field", fieldId: "amount" },
            { kind: "literal", type: "decimal", value: "0" },
          ],
        },
      },
    },
    {
      id: "orders",
      name: "",
      kind: "aggregate",
      datasetId: "sales",
      aggregate: { id: "orders", name: "", op: "count" },
    },
    {
      id: "per-order",
      name: "Revenue per order",
      kind: "formula",
      expression: {
        kind: "call",
        fn: "divide",
        args: [
          { kind: "field", fieldId: "revenue" },
          { kind: "field", fieldId: "orders" },
        ],
      },
    },
    {
      id: "rolling",
      name: "Revenue 7 days",
      kind: "rolling",
      baseMeasureId: "revenue",
      timeDimensionId: "day",
      window: { unit: "day", length: 7 },
    },
    {
      id: "previous",
      name: "Revenue last week",
      kind: "period_offset",
      baseMeasureId: "rolling",
      timeDimensionId: "day",
      offset: { unit: "week", length: 1 },
      output: "value",
    },
  ],
};

/** As `related`, every name given: a blank one stops the preview. */
const named: SemanticModelDefinition = {
  ...related,
  dimensions: related.dimensions.map((d) =>
    d.name ? d : { ...d, name: "Ordered at" },
  ),
  measures: related.measures.map((m) =>
    m.kind === "aggregate" && !m.name
      ? { ...m, name: "Orders", aggregate: { ...m.aggregate, name: "Orders" } }
      : m,
  ),
};

/**
 * A model with a measure error: a sum of a text column, stored before the
 * picker offered only numbers, beside a formula that reads it.
 */
const broken: SemanticModelDefinition = {
  version: 1,
  datasets: ["sales"],
  relationships: [],
  dimensions: [
    { id: "store", name: "Store", datasetId: "sales", fieldId: "store" },
  ],
  measures: [
    {
      id: "revenue",
      name: "Revenue",
      kind: "aggregate",
      datasetId: "sales",
      aggregate: {
        id: "revenue",
        name: "Revenue",
        op: "sum",
        fieldId: "store",
      },
    },
    {
      id: "double",
      name: "Double revenue",
      kind: "formula",
      expression: {
        kind: "call",
        fn: "multiply",
        args: [
          { kind: "field", fieldId: "revenue" },
          { kind: "literal", type: "integer", value: 2 },
        ],
      },
    },
  ],
};

const draft = (
  definition: SemanticModelDefinition,
  patch: Partial<ModelDraft> = {},
): ModelDraft => ({
  id: "00000000-0000-4000-8000-000000000001",
  name: "Sales model",
  definition,
  projectId: null,
  version: 3,
  publishedVersion: 2,
  hasUnpublishedChanges: true,
  inputsDiffer: false,
  updatedAt: "2026-11-01T00:00:00.000Z",
  ...patch,
});

function editor(initial: ModelDraft | null) {
  return (
    <ModelEditor
      workspaceId="workspace"
      sources={sources}
      initial={initial}
      onSaved={() => {}}
      onClose={() => {}}
      onDirty={() => {}}
    />
  );
}

const result: ModelResult = {
  releaseId: null,
  warnings: ["model_filter_value_unknown"],
  operations: 1,
  provenance: [],
  appliedFilter: null,
  groupBy: ["store"],
  stale: true,
  rows: [
    {
      dimensions: { store: "B1" },
      measures: {
        revenue: {
          value: "130.50",
          type: "decimal",
          currency: "EUR",
          status: "ok",
        },
        orders: { value: 4, type: "integer", status: "ok" },
      },
    },
  ],
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

/** The API as the editor sees it: every model preview answers `preview`. */
function stubApi(preview: () => Response) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      String(url).endsWith("/models/preview")
        ? preview()
        : json(404, { error: "not_found" }),
    ),
  );
}

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

/** Mounts the editor, presses Preview and returns the page's markup. */
async function previewed(initial: ModelDraft, locale: "en" | "de") {
  mounted = await mountI18n(editor(initial), locale);
  await settle();
  await click(byRole("button", locale === "en" ? "Preview" : "Vorschau"));
  await settle();
  return document.body.innerHTML;
}

describe("model editor markup (Task 29 characterisation)", () => {
  it.each(["en", "de"] as const)("a new model (%s)", (locale) => {
    expect(renderI18n(editor(null), locale)).toMatchSnapshot();
  });
  it.each(["en", "de"] as const)(
    "two tables with a relationship (%s)",
    (locale) => {
      expect(renderI18n(editor(draft(related)), locale)).toMatchSnapshot();
    },
  );
  it.each(["en", "de"] as const)(
    "two tables with a relationship, published and unchanged (%s)",
    (locale) => {
      expect(
        renderI18n(
          editor(
            draft(related, {
              version: 2,
              hasUnpublishedChanges: false,
              inputsDiffer: true,
            }),
          ),
          locale,
        ),
      ).toMatchSnapshot();
    },
  );
  it.each(["en", "de"] as const)(
    "a model with a measure error (%s)",
    (locale) => {
      expect(
        renderI18n(editor(draft(broken, { publishedVersion: null })), locale),
      ).toMatchSnapshot();
    },
  );
  it.each(["en", "de"] as const)(
    "two tables with a relationship, mounted and previewed (%s)",
    async (locale) => {
      stubApi(() => json(200, result));
      expect(await previewed(draft(named), locale)).toMatchSnapshot();
    },
  );
  it.each(["en", "de"] as const)(
    "a model with a measure error, mounted and previewed (%s)",
    async (locale) => {
      stubApi(() => json(422, { error: "model_measure_unit_mismatch" }));
      expect(
        await previewed(draft(broken, { publishedVersion: null }), locale),
      ).toMatchSnapshot();
    },
  );
  it("a model whose inputs are loading", () => {
    expect(
      renderI18n(editor(draft(broken, { restoredFromVersion: 1 }))),
    ).toMatchSnapshot();
  });
  it.each(["en", "de"] as const)("the preview scope hint (%s)", (locale) => {
    expect(
      renderI18n(
        <PreviewScopeHint
          id="hint"
          dimensions={["Store"]}
          dates={["Reporting day"]}
          disabled
          onFix={() => {}}
        />,
        locale,
      ),
    ).toMatchSnapshot();
  });
});
