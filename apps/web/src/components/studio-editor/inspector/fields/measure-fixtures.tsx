import { act, type ReactNode } from "react";

import type { PublishedModelCatalog } from "@netrics/contracts";
import type {
  DashboardDataFilter,
  TableMeasureWidgetBinding,
} from "@netrics/domain";

import type { StudioAction } from "@/lib/studio-document";
import type { BindableTable, TableMeasureWidget } from "@/lib/studio-tables";
import type { PreparationVersion } from "@/lib/use-preparation-versions";

import { click, settle } from "@/test/interact";
import { accessibleName, allByRole } from "@/test/roles";

import type { ModelMeasureWidget } from "./measure-view";
import {
  TableMeasureDataFields,
  TablePickContext,
  TableViewField,
} from "./table-source";
import { useTablePick, type TablePickInput } from "./use-table-pick";

/*
 * What the measure fields' tests share: models from the cases of the old
 * measure-fields.test.tsx, and a list's choices as a person reads them
 * once it is open.
 */

export const models: PublishedModelCatalog["models"] = [
  {
    modelId: "00000000-0000-4000-8000-000000000010",
    modelName: "Sales",
    measures: [
      { id: "revenue", name: "Revenue" },
      {
        id: "revenue7",
        name: "Revenue, 7 days",
        requiredDimensions: ["day"],
        perDateDimensions: ["day"],
      },
      // Kept per day, but a filter on one day gives one value.
      { id: "daily", name: "Daily revenue", requiredDimensions: ["day"] },
      { id: "byApp", name: "Revenue per app", requiredDimensions: ["app"] },
    ],
    dimensions: [
      { id: "day", name: "Day", type: "date" },
      { id: "app", name: "App", type: "string" },
    ],
  },
];

export const photos: PublishedModelCatalog["models"] = [
  {
    modelId: "00000000-0000-4000-8000-000000000011",
    modelName: "Photos",
    measures: [{ id: "photos", name: "Photos" }],
    dimensions: [
      { id: "taken", name: "Taken", type: "timestamp" },
      { id: "day", name: "Day", type: "date" },
      { id: "album", name: "Album", type: "string" },
    ],
  },
];

/** A model whose measures are read per value of a date (review 2 of #852). */
export const windowed: PublishedModelCatalog["models"] = [
  {
    modelId: "00000000-0000-4000-8000-000000000012",
    modelName: "Sales",
    measures: [
      { id: "revenue", name: "Revenue" },
      {
        id: "revenue7",
        name: "Revenue, 7 days",
        requiredDimensions: ["day"],
        perDateDimensions: ["day"],
        fixedGrainDimensions: ["day"],
      },
      // A comparison with the previous month: groupable by its date or
      // not, but never by weeks or months of it.
      {
        id: "previous",
        name: "Revenue, previous month",
        fixedGrainDimensions: ["day"],
      },
      {
        id: "perSale",
        name: "Revenue per sale",
        requiredDimensions: ["sold"],
        fixedGrainDimensions: ["sold"],
      },
    ],
    dimensions: [
      { id: "day", name: "Day", type: "date" },
      { id: "sold", name: "Sold at", type: "timestamp" },
    ],
  },
];

export type View = "value" | "table" | "bar" | "line";

/** A model-bound measure widget on `model` (the first of `models`). */
export function measureWidget(
  view: View,
  measureIds: string[],
  groupBy: string[] = view === "table" ? ["day"] : [],
  model = models[0]!,
  groupByGrain?: Record<string, "day" | "week" | "month">,
): ModelMeasureWidget {
  return {
    type: "measure",
    id: "00000000-0000-4000-8000-000000000020",
    x: 0,
    y: 0,
    w: 6,
    h: 3,
    title: null,
    binding: {
      modelId: model.modelId,
      measureIds,
      groupBy,
      exclusions: [],
      ...(groupByGrain ? { groupByGrain } : {}),
    },
    options: { view, limit: 20 },
  } as ModelMeasureWidget;
}

export type Choice = {
  name: string;
  disabled: boolean;
  selected: boolean;
  /** The option's second line, if any. */
  description: string;
  /** The heading it is listed under ("Models", "Tables"), if any. */
  group: string;
  /** Its mark: "logo", the initials, or null for none. */
  mark: string | null;
};

/** The choices a Select or Combobox offers: opens it, reads, closes it. */
export async function choicesOf(control: HTMLElement): Promise<Choice[]> {
  await click(control);
  const choices = allByRole("option").map((option) => {
    const description =
      option.querySelector('[data-slot="combobox-item-description"]')
        ?.textContent ?? "";
    const label = option.querySelector('[data-slot="combobox-item-label"]');
    const leading = option.querySelector('[data-slot="combobox-item-leading"]');
    return {
      name: label
        ? (label.textContent ?? "").replace(description, "").trim()
        : accessibleName(option).replace(description, "").trim(),
      disabled: option.getAttribute("aria-disabled") === "true",
      selected: option.getAttribute("aria-selected") === "true",
      description,
      group:
        option
          .closest('[data-slot="combobox-group"]')
          ?.querySelector('[data-slot="combobox-group-label"]')?.textContent ??
        "",
      mark: leading
        ? leading.querySelector("img")
          ? "logo"
          : (leading.textContent ?? "").trim()
        : null,
    };
  });
  await act(async () => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  await settle();
  return choices;
}

// ── Tables (#947), from the cases of the old table-measure-fields.test.tsx.

export const DATASET = "00000000-0000-4000-8000-0000000000aa";
export const CONNECTION = "00000000-0000-4000-8000-0000000000cc";
export const PREPARED = "prepared:00000000-0000-4000-8000-0000000000dd:kept";

export const table = (
  overrides: Partial<BindableTable> & Pick<BindableTable, "id" | "name">,
): BindableTable => ({
  kind: "manual",
  fields: [],
  generationId: null,
  rowCount: 1,
  schemaVersion: 1,
  aggregated: false,
  expiresAt: null,
  connectionId: null,
  ...overrides,
});

export const tables: BindableTable[] = [
  table({
    id: DATASET,
    name: "Orders",
    kind: "source",
    connectionId: CONNECTION,
    reportingFieldId: "ordered_on",
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "amount", name: "Amount", type: "number", nullable: false },
      { id: "ordered_on", name: "Ordered on", type: "date", nullable: false },
      { id: "country", name: "Country", type: "string", nullable: true },
      { id: "raw", name: "Raw", type: "json", nullable: true },
    ],
  }),
  table({
    id: "00000000-0000-4000-8000-0000000000ab",
    name: "Events",
    kind: "source",
    connectionId: CONNECTION,
    rowLimitExceeded: true,
  }),
  table({
    id: "00000000-0000-4000-8000-0000000000ac",
    name: "Targets",
    fields: [{ id: "goal", name: "Goal", type: "integer", nullable: false }],
  }),
  table({
    id: PREPARED,
    name: "Teams",
    kind: "prepared",
    schemaVersion: 3,
    fields: [{ id: "team", name: "Team", type: "string", nullable: false }],
  }),
];

export const tableModels: PublishedModelCatalog["models"] = [
  {
    modelId: "00000000-0000-4000-8000-000000000010",
    modelName: "Sales",
    measures: [{ id: "revenue", name: "Revenue" }],
    dimensions: [{ id: "day", name: "Day", type: "date" }],
  },
];

export const connections = {
  [CONNECTION]: {
    name: "Shop EU",
    state: {} as never,
    connector: {
      name: "Shopify",
      brandColor: null,
      logo: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    },
  },
};

export const tableWidget = (
  binding: Partial<TableMeasureWidgetBinding> = {},
  view: View = "value",
): TableMeasureWidget => ({
  type: "measure",
  id: "00000000-0000-4000-8000-000000000020",
  x: 0,
  y: 0,
  w: 6,
  h: 3,
  title: null,
  binding: {
    table: { ref: DATASET },
    values: [{ op: "sum", fieldId: "amount" }],
    groupBy: [],
    exclusions: [],
    ...binding,
  },
  options: { view, limit: 20 },
});

/** Published versions of PREPARED: version 1's output had an amount. */
export const preparedVersions: PreparationVersion[] = [
  { version: 3, createdAt: "2026-12-02T10:00:00.000Z", active: true },
  {
    version: 1,
    createdAt: "2026-11-20T10:00:00.000Z",
    active: false,
    outputs: {
      kept: [
        { id: "team", name: "Team", type: "string", nullable: false },
        { id: "amount", name: "Amount", type: "number", nullable: false },
      ],
    },
  },
];

/**
 * A table-bound widget's Data tab fields and its View, as the inspector
 * draws them inside the table's scope (versions given, not loaded).
 */
export function tableFieldsUi(
  entry: TableMeasureWidget,
  {
    filters = [],
    versions = preparedVersions,
    dispatch = () => {},
  }: {
    filters?: DashboardDataFilter[];
    versions?: PreparationVersion[];
    dispatch?: (action: StudioAction) => void;
  } = {},
) {
  return (
    <TablePickFixture
      widget={entry}
      models={tableModels}
      tables={tables}
      filters={filters}
      dispatch={dispatch}
      workspaceId="workspace"
      versions={versions}
    >
      <TableMeasureDataFields
        widget={entry}
        givenVersions
        models={tableModels}
        tables={tables}
        tablesFailed={false}
        connections={connections}
        filters={filters}
        dispatch={dispatch}
        workspaceId="workspace"
        slideId={null}
        onFilterDraftChange={() => {}}
      />
      <TableViewField widget={entry} />
    </TablePickFixture>
  );
}

/** The table's scope as the inspector's `FamilyScope` gives it. */
function TablePickFixture({
  children,
  ...input
}: TablePickInput & { children: ReactNode }) {
  const pick = useTablePick(input);
  return <TablePickContext value={pick}>{children}</TablePickContext>;
}
