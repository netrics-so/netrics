# 0032 — Table bindings, the rows widget and field formats

Status: accepted (2026-12-04; milestone 13.3,
[#947](https://github.com/netrics-so/netrics/issues/947),
[#948](https://github.com/netrics-so/netrics/issues/948),
[#959](https://github.com/netrics-so/netrics/issues/959)). The owner agreed
the design pass on 2026-12-04 (the decision comment on #947); decisions
marked **[owner]** are his.

Extends ADR 0022 (§4 query semantics, §5 widget bindings and filters),
ADR 0028 (time grains) and ADR 0031 (live screens). Amends ADR 0022 §5
for the rows widget's bounded projection and ADR 0019 §2 for the `rows`
type, and adds a note to ADR 0026 §1 about `format`.

## Context

A number, chart or table of a table's rows needs a preparation, a
published model and a measure today (ADR 0022). For "sum of amount per
country" that is three objects to create and publish. The product gap
audit (#983) puts this first among the gaps against tools such as Power
BI. Milestone 13.3 lets a widget use a table directly, shows rows of a
table on a slide, and gives fields formats that widgets understand.

Constraints:

- One query engine. Filters, time grains, windows, currencies, snapshots
  and freshness must mean the same for a table as for a model.
- Released TV builds decode measure payloads with a required `modelId`
  (NetricsKit `MeasureMetadata.modelId`); a widget without one becomes
  `.unsupported` on those screens.
- Shared filters must keep applying to every widget or be excluded
  explicitly (ADR 0022 §5).
- Devices never receive source rows, formulas or credentials (ADR 0022 §5).

## Decision

### 1. A table binding compiles to an in-memory single-table model **[owner]**

A measure widget binds either to a published model (as before) or to a
table. `measureWidgetBindingSchema` (`packages/contracts`) is a union of
the model binding and:

```ts
{
  table: { ref: dataSourceId, version?: number },
  values: [{ op: "sum"|"count"|"distinct_count"|"avg"|"min"|"max", fieldId? }], // 1–10
  groupBy: fieldId[],            // at most 3
  groupByGrain?: { [fieldId]: "day"|"week"|"month" },
  dateFieldId?: fieldId,
  fieldTypes?: { [fieldId]: DataType },   // set by the server on save
  filter?, exclusions, interaction?
}
```

`tableModelDefinition(table, binding)` (`packages/domain/src/table-binding.ts`,
pure) builds the model the query runs on:

- one dataset (the table), no relationships;
- one dimension per field except JSON fields; **dimension ids are the field
  ids**, so a binding's grouping, grains and filter name fields directly;
- one aggregate measure per value, with **positional ids `v1`…`v10`**
  (field ids may be 100 characters, and the same field may be read twice);
  a measure is named after its field, a row count after its table, without
  operator words, so no new UI strings reach screens (the widget's column
  labels rename them);
- the aggregations a field offers are exactly those `aggregateAcceptsField`
  allows for its type (sum and average read numbers, JSON only counts);
- the **date field** (`dateFieldId`, else the dataset's reporting field
  when it is a `date`, ADR 0026 §4) becomes the reporting-date dimension
  a widget's own period reads (`options.period`, #784); other date fields
  are instants, so they can still be grouped and filtered. A timestamp is
  no reporting date here: a period compares dates;
- a pinned preparation `version` becomes the dependencies the loader
  reads the output at (`{ prepared: { <preparationId>: version } }`).

`measureQueryBinding(binding)` turns any binding into what the query
reads (`measureIds` = `v1`…), so the existing query building
(`dashboardModelQuery`), views, order, totals, grains and interactions
work unchanged on both kinds. Nothing is stored besides the binding: no
hidden models, no second query path.

Alternatives considered: stored hidden models per widget (a second
lifecycle to publish, migrate and clean up, and impact analysis on objects
nobody sees), and a separate SQL path for tables (a second set of filter,
currency, grain and window semantics). Both were rejected.

### 2. Which tables, which version

- Eligible: data sources of kind `source` (connector datasets), `manual`
  and `prepared` (a preparation's published output), as `GET data/sources`
  lists them. Refs are the dataset id or `prepared:<id>:<output>`.
  `observations` and `resources` are not tables a widget binds to
  (`table_binding_source_unsupported`). A table over the workspace's query
  row budget (`rowLimitExceeded`) is listed but cannot be chosen.
- Connector datasets follow their current generation; manual tables their
  current snapshot; preparation outputs their latest published version,
  unless the widget pins `version` **[owner]**. A version on any other
  table is refused (`table_binding_version_unsupported`).

### 3. The fields a binding was saved against

On save the server records the types of every field the binding reads
(values, grouping, date field and the fields its filter names) in
`fieldTypes` (`tableBindingFieldTypes`). When a field later disappears or
changes type, the widget fails with **`table_field_changed`**, as a model
widget fails with `data_model_schema_changed`, instead of reading
something else. A field the table does not have is `table_field_not_found`.

### 4. Shared filters map to table fields

A filter mapping is `{ modelId, dimensionId }` or `{ table: ref, fieldId }`.
Mappings stay explicit and saved; the Studio proposes a table mapping
automatically on an exact dataset and field match, and a table without a
match needs a mapping or an exclusion, as a model does. A filter maps each
source (model or table) at most once. The dimension-value search used by
the filter bar has a table variant.

### 5. Server, devices and impact

- `queryDashboardMeasure` gets a table branch: it loads the table's
  current fields, builds the definition and runs it through the engine
  (`queryDataTable`, `queryDataModel`'s evaluation with a supplied
  definition and no release).
- Freshness and source health resolve through
  `modelSourceDatasets({ bindings, dependencies })`, which needs no stored
  model, so a table-bound widget shows the same freshness footer and
  connection health as a model widget.
- The widget's metadata carries a deterministic **UUIDv5 `modelId`** derived
  from the table ref, the table's name as `modelName`, and only the
  widget's own measures and grouped fields, so released TV builds decode
  and render table-bound widgets unchanged and the payload stays small.
- Impact analysis and preparation deletes count table-bound widgets and
  table mappings as dependents of their preparation, and of every
  preparation a pinned version reads. A dashboard save with a table binding
  or mapping takes ROW EXCLUSIVE on data_preparations before its checks;
  a preparation delete takes SHARE ROW EXCLUSIVE before its snapshot, as
  for models and their mappings.
- Authorization (ADR 0022: preview is not implied by a dashboard result):
  an unsaved table binding (`dashboards/data/preview`) and a lookup of any
  table field's values (`dashboards/tables/values` with `table`) need
  `data:preview`. Viewers read saved widgets through `dashboards/:id/data`
  and browse only the field a saved dashboard's filter maps to
  (`dashboards/tables/values` with `dashboardId` and `filterId`), at the
  version a widget of that dashboard pins.
- Model bindings follow the same rule (#1007): every unsaved widget in
  `dashboards/data/preview` and any model dimension's values
  (`dashboards/models/:id/dimensions/:dimensionId/values`) need
  `data:preview`. A saved dashboard's filter, model- or table-mapped, is
  browsed through `dashboards/:id/filters/:filterId/values` (which the
  `tables/values` viewer form also answers): the union, over the saved
  measure, latest-items and state widgets that follow the filter, of the
  values each widget's own saved query can show (its source and pinned
  version, its filter and period, its slide's scope and the dashboard's
  fixed values; every viewer choice open), grouped by the mapped dimension
  or field. A model widget counts the rows of the datasets it reads (its
  measures' facts under their aggregates' own filters, an items widget's
  images, a state widget's states) through the model's relationships, in
  place of the model's measures, so a value no row of those reaches is not
  offered. A table widget counts the table's rows per value of the field,
  not its own aggregates regrouped. The saved binding is checked against
  the current release or table first, at its saved grain; a broken widget,
  or one broken by another filter's changed type, offers nothing, while
  the requested filter's own changed type (read from the release or the
  table's schema) is `dashboard_filter_type_changed`. The search runs in
  each widget's query, by value and by a dimension's label, before its
  1,000-group limit.
- The rest of the boundary (#1015, ADR 0022 "Authorization and
  visibility"): viewers read only what saved dashboards show. The table
  and field behind each published-model dimension are no longer withheld
  per role: the whole catalogue (`dashboards/published-models`) needs
  `data:preview`, since only the Studio reads it. A published model's own
  query route (`data/models/:id/query`) and every connection metric and
  review route need `data:explore`; saved connection, review and compare
  widgets are read through `dashboards/:id/widgets/:widgetId/…`.
- Table-bound dashboards bypass the legacy payload cache like model-bound
  ones.
- Storage: `dashboard_widgets_model_valid` allows a measure widget without
  `model_id` when its binding names a table.
- Live screens (ADR 0031) are woken by the triggers that already exist on
  data generations and preparations, and (migration 0106, #959) by a new
  schema version of a dataset or a renamed one (`data_schema_versions`,
  `data_datasets`), so a changed field format reaches screens at once.

### 6. A failed refresh shows an error **[owner]**

A table-bound widget has no published release, so the last-valid fallback
(ADR 0022 addendum) does not apply: a failed query shows the error state.
A fallback through table query snapshots is follow-up
[#995](https://github.com/netrics-so/netrics/issues/995). "Promote to a
model measure" is backlog, [#996](https://github.com/netrics-so/netrics/issues/996)
**[owner]**.

### 7. Rows widget (`rows`, #948)

A new widget type `rows`, separate from the observation-based `table`
(ADR 0019 §6), shows the rows of a table or of a model **[owner: models
too]**:

- Source `{ modelId } | { table }`; `columns` 1–8 (`{ id, label?, format? }`);
  `sort { columnId, direction }`; `limit` 1–50 (default 10); `filter`;
  `exclusions`.
- The query groups by the columns plus hidden key fields (at most 10) with
  a row count, so equal rows stay apart. A table without keys, and a model,
  show distinct combinations, which the Studio says. The engine's
  `orderBy` also accepts a dimension.
- Data: `{ columns: [{ id, name, type, format }], rows: [{ cells }], totalRows }`.

**Amends ADR 0022 §5.** Devices may receive this bounded projection of
rows: at most 50 rows of at most 8 columns, text cut at 200 characters,
evaluated on the server under the device's scope. Fields classified
`personal` (ADR 0026 §1) may be columns on screens only after an explicit
warning and confirmation in the Studio (English and German) **[owner]**.
Source rows as such, formulas and credentials still never reach devices.

**Amends ADR 0019 §2.** `rows` is sent only to clients that ask for it
(`?features=rows`, `DEVICE_FEATURES`); other clients get a text widget that
asks to update the app (`withoutWidgetType`), instead of the empty cell an
unknown type gets. Its content layout is a domain function with
`studio-layout.json` vectors and a Swift port, like every type since
ADR 0019: `rowsWidgetLayout` (the title, then the column heads and each
row on one line at the cell size, text that does not fit ending in "…"),
`rowsWidgetRowsShown` (the rows that fit above the footer; when rows are
left out, "12 of 87 rows"), `rowsWidgetDistinctShown` (distinct
combinations always say so: "Distinct combinations" in its own line while
every row fits with it, else "12 of 87 combinations", also where only the
note would cut a row) and `rowsWidgetColumnWidths` (numeric columns first
keep the width their head and cells need, when they all fit; text columns
share the rest). Minimum 4 × 3; a new widget asks for as many rows as fit
its default 6 × 4 at 16:9, so it starts without a `rows_cut` note, which
counts the "N of M" line as screens do. In the scroll view a rows widget
at least 6 columns wide spans the row, as a table does.

Consent is per field and enforced by the server (#948 review). The
binding lists the personal fields the editor explicitly confirmed
(`personalFields`): displayed fields, a column's own field, a dimension's
label or an amount's currency, by field id for a table source and as
`<datasetId>:<fieldId>` for a model source, so confirming one dataset's
`email` never covers another's. On save and on every read, every
displayed field classified personal, as published or as the read
evaluates it now (a preparation passes on its inputs' current
classifications), must be in that list; otherwise the widget is refused
(`rows_personal_field_unconfirmed`) with the columns and their fields
(`personalColumns`, `personalFieldIds`, `personalColumnFields`). A save
that is refused says the same, and which widget (`widgetId`, else
`slideIndex` and `widgetIndex`). A save needs the fields as they evaluate
now; a read whose current evaluation fails (a preparation's input
changed) checks the published fields and the fields the read actually
used, so a model's last valid rows still answer.

R1's `allowPersonal` is gone: the contract does not accept it, and where
an R1-created widget stored it, it is ignored on read, so the widget is
refused until someone confirms its fields; the next save drops it. No
migration: rows were not in any released UI.

The Studio asks before a personal field is shown: the question names the
columns and says every TV and kiosk showing the dashboard shows them to
anyone in the room; confirming adds exactly the fields named, never
other fields of a column in their place. The fields asked for are the
union of what the catalogue says (`GET data/sources` carries each field's
`classification`; the published-model catalogue gives each dimension the
fields a column shows, `displayedFieldIds`, and which of them are
personal as published, `personalFieldIds`) and what the server names for
the proposed binding read without a confirmation; a column whose
classification cannot be told asks when the server cannot be asked.
Removing a column removes its fields; another source or version clears
the list. Adding a widget or changing a widget's type to rows asks
first; cancel changes nothing, and an answer that comes after another
choice (another slide, another type, another edit of the column) is
dropped. A check that does not answer is no gap: the save is checked
again, and the Studio asks for the fields the refusal names.

### 8. Field formats (#959)

```ts
| { kind: "number", decimals? } | { kind: "count" }
| { kind: "percent", base: "ratio"|"points", decimals? }
| { kind: "currency", currency?: ISO 4217, decimals? }
| { kind: "duration", unit: "ms"|"s"|"min"|"h"|"d" }
```

- Stored first on fields (`DataField.format`: SDK field member, manual
  table editor, preparation outputs) plus a per-widget override
  (`options.formats[id]`); on model measures only if time allows
  **[owner]**. A currency without a code reads the field's `currencyField`.
- A format survives select, rename, filter, deduplicate and append, and is
  dropped by calculate and cast. Grouping keeps it for sum, average,
  minimum and maximum; a count becomes `count`. A presentation-only
  `format` preparation node sets one.
- Precedence: widget override, measure, field, what the unit or currency
  implies, the type's default.
- Formatting lives in `packages/domain`, with `test-vectors/field-formats.json`
  read by the web and Swift tests, so web and TV format alike.
- Old TV builds ignore `format`; the server also fills the legacy cell
  fields where it can (a fixed currency into `cell.currency`, percent
  points as unit `percent`, a count as unit `count`). Values are never
  rewritten.

Implementation (F2, #959):

- Stored on `DataField.format` (the dataset definition's JSON, so a manual
  table's format is part of its next schema version; no column), on a
  preparation's `format` step, on `ModelMeasure.format` (the model
  definition) and in a measure widget's `options.formats` by measure id.
- `modelMeasureFormat` (domain) gives a measure's format before a widget's
  override: its own, else its field's through the aggregation
  (`aggregateFormat`); a window or an earlier period's value reads as its
  base measure, a formula and a percent change have none. Model widgets read
  field formats from the published release's bindings, so a model picks up a
  changed field format when it is published again; table-bound widgets read
  the table's current fields.
- The catalogue (`dashboardMeasureMetadataSchema`) has `type` and `format`
  per measure and `format` per dimension. Each measure cell of dashboard
  data and device payloads carries its resolved `format`
  (`withCellFormat`: override, else measure or field), plus the legacy
  fields where the cell has none: a fixed currency as `currency`, percent
  in points as unit `percent`, a count as unit `count`. A ratio percent
  cannot be said without rewriting the value, so older builds show it as a
  plain number.
- Without a format, amounts read in major units with their code on web and
  TV alike (#1006): `EUR_minor` and `currency_minor/count` as `1.50 EUR`, a
  ratio of amounts of one currency as a plain number, a rate with its words
  (`300 clicks/EUR`, `200 JPY/EUR`). A unit of several operators names no
  brackets and is never scaled (#1008). An implied format never scales
  differently from none.
- Formats are presentation only end to end: a calculation over cells (a
  compare widget's numerator, denominator and ratio) reads the query's
  cells, never the format or the legacy fields. A grouping value is shown in
  its dimension's format (its label wins), and the value itself stays the
  group's for clicks. Where a widget's format hides an amount's currency, a
  split line names it. A save drops overrides for measures the widget does
  not show. The engine version of prepared and query caches is 5, so
  outputs cached before fields carried formats are computed again.
- Pickers: `fieldFits(slot, field)` (values take numbers, a time axis days
  and times, a currency column text) and `suggestedAggregation` (the
  average of a percentage, else the sum of a number).

**Note on ADR 0026 §1.** `format` becomes an optional, presentation-only
field member like `role`: it never changes values, keys, storage or
retention, and version compatibility ignores it. Adding it is an SDK
release (a minor version), not a new dataset contract.

## Consequences

- Most dashboards need no model: a table and a widget suffice. Models stay
  the place for relationships, formulas, windows and reuse across widgets.
- Table bindings depend on the table's live schema; `table_field_changed`
  makes a breaking change visible rather than silent.
- Until #995, a failing table query shows an error, not the last valid
  value.
- Older TV builds show table-bound measure widgets; they need an update for
  `rows` and for formats beyond the legacy cell fields.

## Implementation

Slices, one PR each: F1 formats in the domain and vectors; T1 contract
union, filter-mapping union and `tableModelDefinition` with this record;
T2 server (table branch, save validation, preview, impact, migration);
T3 Studio picker; F2 format storage and pickers; R1–R3 rows widget
(server, web, NetricsKit).
