import { z } from "zod";
import {
  DATA_TYPES,
  DASHBOARD_MEASURE_VIEWS,
  PERIODS,
  SERVICE_STATE_OVERRIDES_MAX,
  SERVICE_STATE_VALUE_MAX,
  SERVICE_STATES,
  TABLE_BINDING_FIELDS_MAX,
  TABLE_MEASURE_OPS,
  TABLE_MEASURE_VALUES_MAX,
  TIME_GRAINS,
  type DashboardDataFilter,
  type DashboardFilterValue,
  type ItemsWidgetBinding,
  type MeasureWidgetBinding,
  type ModelMeasureWidgetBinding,
  ROWS_COLUMNS_MAX,
  ROWS_LIMIT_DEFAULT,
  ROWS_LIMIT_MAX,
  type RowsWidgetBinding,
  type StateWidgetBinding,
  type TableMeasureWidgetBinding,
} from "@netrics/domain";
import { CUSTOM_API_IMAGE_NEWEST_MAX } from "./images.js";
import { fieldFormatSchema } from "./field-format.js";
import {
  dataExpressionSchema,
  dataSourceIdSchema,
  modelMeasureCellSchema,
  modelQueryResponseSchema,
} from "./data-processing.js";
const id = z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_.-]{0,99}$/);
const scalar = z.union([
  z.string().max(65536),
  z.number().finite(),
  z.boolean(),
  z.null(),
]);
export const dashboardFilterValueSchema: z.ZodType<
  DashboardFilterValue,
  DashboardFilterValue
> = z
  .discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("values"),
      values: z.array(scalar).max(100),
    }),
    z.strictObject({ kind: z.literal("range"), from: scalar, to: scalar }),
  ])
  .nullable();
export const dashboardDataFilterSchema: z.ZodType<
  DashboardDataFilter,
  DashboardDataFilter
> = z.strictObject({
  id,
  name: z.string().trim().min(1).max(100),
  type: z.enum(DATA_TYPES).exclude(["json"]),
  mode: z.enum(["values", "range"]),
  /**
   * Where the filter applies: a published model's dimension, or a field of
   * a table widgets are bound to directly (#947, ADR 0032), by its data
   * source id.
   */
  mappings: z
    .array(
      z.union([
        z.strictObject({ modelId: z.uuid(), dimensionId: id }),
        z.strictObject({ table: dataSourceIdSchema, fieldId: id }),
      ]),
    )
    .max(100),
  defaultValue: dashboardFilterValueSchema,
  fixedValue: dashboardFilterValueSchema.optional(),
});
export const dashboardDataFiltersSchema = z
  .array(dashboardDataFilterSchema)
  .max(30);
export const dashboardFilterExclusionSchema = z.strictObject({
  filterId: id,
  reason: z.string().trim().min(1).max(200),
});
const measureBindingShape = {
  groupBy: z.array(id).max(3),
  /**
   * Per grouped date or timestamp dimension, the calendar bucket it is
   * grouped into (#838, ADR 0028): day, ISO week (Monday) or month. The
   * group's value is the bucket's first day, a date; a timestamp's day
   * is its day in the workspace time zone.
   */
  groupByGrain: z.record(id, z.enum(TIME_GRAINS)).optional(),
  filter: dataExpressionSchema.optional(),
  exclusions: z.array(dashboardFilterExclusionSchema).max(30).default([]),
  /** Selecting a category, point or row value sets this shared filter.
   * Browser-only; device payloads never include it. */
  interaction: z.strictObject({ filterId: id }).optional(),
};
export const modelMeasureWidgetBindingSchema: z.ZodType<ModelMeasureWidgetBinding> =
  z.strictObject({
    modelId: z.uuid(),
    measureIds: z.array(id).min(1).max(10),
    ...measureBindingShape,
  });
/**
 * A measure widget bound directly to a table (#947, ADR 0032): one
 * aggregate per value (measure ids `v1`…`v10` by position), grouped by
 * the table's fields (dimension ids are field ids). Connector datasets and
 * manual tables follow their current data; a preparation's output follows
 * its latest published version unless `version` pins one.
 */
export const tableMeasureWidgetBindingSchema: z.ZodType<TableMeasureWidgetBinding> =
  z.strictObject({
    table: z.strictObject({
      ref: dataSourceIdSchema,
      version: z.number().int().positive().optional(),
    }),
    values: z
      .array(
        z.union([
          /** A count of rows, or of a field's values that are not null. */
          z.strictObject({ op: z.literal("count"), fieldId: id.optional() }),
          z.strictObject({
            op: z.enum(TABLE_MEASURE_OPS).exclude(["count"]),
            fieldId: id,
          }),
        ]),
      )
      .min(1)
      .max(TABLE_MEASURE_VALUES_MAX),
    ...measureBindingShape,
    /**
     * The date field a widget's own period reads (its reporting date);
     * absent: the dataset's reporting field, when it is a date.
     */
    dateFieldId: id.optional(),
    /**
     * The types of the fields the binding reads, as saved (set by the
     * server): a field that disappears or changes type fails with
     * `table_field_changed`.
     */
    fieldTypes: z
      .record(id, z.enum(DATA_TYPES))
      .refine(
        (types) => Object.keys(types).length <= TABLE_BINDING_FIELDS_MAX,
        { message: `at most ${TABLE_BINDING_FIELDS_MAX} fields` },
      )
      .meta({ maxProperties: TABLE_BINDING_FIELDS_MAX })
      .optional(),
  });
export const measureWidgetBindingSchema: z.ZodType<MeasureWidgetBinding> =
  z.union([modelMeasureWidgetBindingSchema, tableMeasureWidgetBindingSchema]);
export const measureWidgetOptionsSchema = z.object({
  view: z.enum(DASHBOARD_MEASURE_VIEWS).default("value"),
  limit: z.number().int().min(1).max(1000).default(20),
  /**
   * The groups by one of the widget's measures instead of by its
   * dimensions (#768): a table's top `limit`. Groups without a value come
   * last; amounts are ranked within their currency.
   */
  order: z
    .strictObject({ measureId: id, direction: z.enum(["asc", "desc"]) })
    .optional(),
  /**
   * Shorter column heads for a table, by dimension or measure id (#768):
   * "Downloads" where the widget's title already says "Downloads and user
   * installs". Without one, the model's name.
   */
  labels: z.record(id, z.string().trim().min(1).max(60)).optional(),
  /**
   * A period of the workspace's days the widget reads (#784): "last 30
   * days" on the model's reporting-date dimension, as connection widgets
   * read theirs, whatever the dashboard's date filter says (which the
   * widget should then exclude). Absent: the filters' range.
   */
  period: z.enum(PERIODS).optional(),
  /**
   * The zone whose days `period` reads (#876): "UTC" for a model whose
   * days are UTC (the Developer Portfolio's deploys, costs and usage), so
   * "today" is the UTC day its rows are dated by. Absent: the workspace's.
   */
  periodTimeZone: z.literal("UTC").optional(),
  /**
   * "previous": the period just before `period` (#876): with "today", the
   * last complete day, as "active users yesterday" reads it. Absent: the
   * period itself.
   */
  periodWindow: z.literal("previous").optional(),
  /**
   * How a measure is shown on this widget, by measure id (#959, ADR 0032
   * §8): over the measure's and its field's format.
   */
  formats: z
    .record(id, fieldFormatSchema)
    .refine((formats) => Object.keys(formats).length <= 10, {
      message: "at most 10 formats",
    })
    .meta({ maxProperties: 10 })
    .optional(),
});
/**
 * A latest-items widget's binding (#810): a published model and its
 * dimensions for the image (a string field with role "image"), the title,
 * an optional subtitle and the time (date or timestamp, newest first).
 */
export const itemsWidgetBindingSchema: z.ZodType<ItemsWidgetBinding> =
  z.strictObject({
    modelId: z.uuid(),
    imageDimensionId: id,
    titleDimensionId: id,
    subtitleDimensionId: id.optional(),
    timeDimensionId: id,
    filter: dataExpressionSchema.optional(),
    exclusions: z.array(dashboardFilterExclusionSchema).max(30).default([]),
  });
export const itemsWidgetOptionsSchema = z.object({
  /** All at once in a grid, or one at a time. */
  layout: z.enum(["grid", "rotate"]).default("grid"),
  /** The newest items shown; a grid shows those that fit. */
  count: z.number().int().min(1).max(CUSTOM_API_IMAGE_NEWEST_MAX).default(6),
  /** Rotate: seconds per item. */
  rotateSeconds: z.number().int().min(3).max(60).default(8),
  imageFit: z.enum(["cover", "contain"]).default("cover"),
  showTime: z.boolean().default(true),
});
export type ItemsWidgetOptions = z.infer<typeof itemsWidgetOptionsSchema>;
/** A stored item image, served by netrics only (never the source URL). */
export const itemsWidgetImageSchema = z.object({
  id: z.uuid(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export const itemsWidgetItemSchema = z.object({
  /** At most 200 characters; longer values are cut with "…". */
  title: z.string().max(200).nullable(),
  subtitle: z.string().max(200).nullable(),
  /** ISO date or timestamp as stored; clients word it in the viewer's time zone. */
  time: z.string().max(40).nullable(),
  /** Null: the image was not stored (yet), was skipped, or has no URL. */
  image: itemsWidgetImageSchema.nullable(),
});
export type ItemsWidgetItem = z.infer<typeof itemsWidgetItemSchema>;
/**
 * A state widget's binding (#875, ADR 0019 section 15): a published model
 * and its dimensions for each item's name (a string) and state (a string,
 * or a boolean health flag), optionally the time it last changed (a date
 * or timestamp) and a "rolled back" flag (a boolean).
 */
export const stateWidgetBindingSchema: z.ZodType<StateWidgetBinding> =
  z.strictObject({
    modelId: z.uuid(),
    nameDimensionId: id,
    stateDimensionId: id,
    changedAtDimensionId: id.optional(),
    rolledBackDimensionId: id.optional(),
    filter: dataExpressionSchema.optional(),
    exclusions: z.array(dashboardFilterExclusionSchema).max(30).default([]),
  });
/** The most items a state list shows (#875). */
export const STATE_LIST_MAX = 20;
export const stateWidgetOptionsSchema = z.object({
  /** One item's state, or a list, problems first. */
  layout: z.enum(["list", "single"]).default("list"),
  /**
   * Single: the name of the item shown; null shows the most urgent item
   * (with a slide scoped to a project, usually its only one). Kept
   * exactly as written, spaces included (#900): the item matches whole.
   */
  item: z.string().min(1).max(200).regex(/\S/).nullable().default(null),
  /** List: the most items listed; the rest is "+N more". */
  limit: z.number().int().min(1).max(STATE_LIST_MAX).default(8),
  /** The time the state last changed, when the binding names it. */
  showChanged: z.boolean().default(true),
  /**
   * Source values mapped to a state, over the built-in words
   * (`normalizeServiceState`); keys compare case-insensitively.
   */
  states: z
    .record(
      z.string().trim().min(1).max(SERVICE_STATE_VALUE_MAX),
      z.enum(SERVICE_STATES),
    )
    .refine(
      (states) => Object.keys(states).length <= SERVICE_STATE_OVERRIDES_MAX,
      { message: `At most ${SERVICE_STATE_OVERRIDES_MAX} state values` },
    )
    .default({}),
});
export type StateWidgetOptions = z.infer<typeof stateWidgetOptionsSchema>;
export const stateWidgetItemSchema = z.object({
  /** At most 200 characters; longer values are cut with "…". */
  name: z.string().max(200).nullable(),
  state: z.enum(SERVICE_STATES),
  /** A qualifier on up: production serves an older build (Vercel). */
  rolledBack: z.boolean(),
  /** ISO date or timestamp as stored, when the binding names one. */
  changedAt: z.string().max(40).nullable(),
  /** The source value as read, for the Studio's mapping (60 characters). */
  value: z.string().max(SERVICE_STATE_VALUE_MAX).nullable(),
});
export type StateWidgetItem = z.infer<typeof stateWidgetItemSchema>;
export const dashboardFilterValuesSchema = z.record(
  id,
  dashboardFilterValueSchema,
);
/**
 * A paired screen's fixed scope (#500): per shared filter of its dashboard,
 * the values or range it may show. Every entry must restrict something.
 */
export const deviceFilterScopeSchema = z
  .record(
    id,
    z.discriminatedUnion("kind", [
      z.strictObject({
        kind: z.literal("values"),
        values: z.array(scalar).min(1).max(100),
      }),
      z.strictObject({ kind: z.literal("range"), from: scalar, to: scalar }),
    ]),
  )
  .refine((scope) => Object.keys(scope).length <= 30, {
    message: "at most 30 filters",
  });
/**
 * A slide's scope (#707): per shared filter of its dashboard, the values or
 * range every widget on the slide applies. The same rules as a screen's.
 */
export const slideFilterScopeSchema = deviceFilterScopeSchema;
/** As stored and shown: the dashboard the scope was set for, and its values. */
export const deviceScopeSchema = z.object({
  dashboardId: z.uuid(),
  values: deviceFilterScopeSchema,
});
export type DeviceScope = z.infer<typeof deviceScopeSchema>;
export const dashboardDataQuerySchema = z.strictObject({
  values: dashboardFilterValuesSchema.default({}),
});
export const dashboardMeasureMetadataSchema = z.object({
  modelId: z.uuid(),
  modelName: z.string(),
  measures: z.array(
    z.object({
      id,
      name: z.string(),
      requiredDimensions: z.array(id).optional(),
      /** The part of requiredDimensions the measure must be grouped by (its
       * rolling windows and day/week offsets): a filter fixing the date does
       * not give it a single value. */
      perDateDimensions: z.array(id).optional(),
      /** The dimensions the measure is read per value of (#838): the
       * required ones and the date of its windows and comparisons. A time
       * grain may not bucket them (a date keeps "day"). */
      fixedGrainDimensions: z.array(id).optional(),
      /** The value is a change ratio, (current − previous) / |previous|;
       * clients show it as a percentage. */
      percentChange: z.literal(true).optional(),
      /** The unit its values carry (#835), as cells do; absent: none or
       * unknown. The Studio's readability check counts its words. */
      unit: z.string().optional(),
      /** The type of its values (#959); absent: unknown (the query says why). */
      type: z.enum(DATA_TYPES).optional(),
      /**
       * How it is shown before a widget's override (#959, ADR 0032 §8): the
       * measure's own format, else its field's through the aggregation (a
       * count is `count`). Absent: as its type and unit show it.
       */
      format: fieldFormatSchema.optional(),
    }),
  ),
  dimensions: z.array(
    z.object({
      id,
      name: z.string(),
      type: z.enum(DATA_TYPES),
      /** The field's presentation role: "image", an image URL (#810). */
      role: z.literal("image").optional(),
      /** The field's format (#959). */
      format: fieldFormatSchema.optional(),
      /** The field's unit, which a format reads ("EUR_minor" is cents). */
      unit: z.string().optional(),
      /**
       * The dimension holding its currency (a money field's
       * `currencyField`): a row grouped by both names the amount's currency.
       */
      currencyDimensionId: id.optional(),
    }),
  ),
});
/** The fields of a freshness summary (ADR 0025 section 7). */
const freshnessSummaryShape = {
  kind: z.enum(["periodic", "continuous"]),
  /** The stream's name in the payload's language ("Sales"). */
  stream: z.string().min(1),
  /** The oldest check of the rows used: when netrics last read them. */
  fetchedAt: z.iso.datetime(),
  /** YYYY-MM-DD, the provider's last complete day; never converted. */
  dataThrough: z.iso.date().optional(),
  /** A stream published by calendar month: name the month, not the day. */
  period: z.literal("month").optional(),
  /** When the period after dataThrough should be published, when known. */
  nextExpectedAt: z.iso.datetime().optional(),
  /** A sync after nextExpectedAt (plus grace) still did not find the period. */
  late: z.literal(true).optional(),
  /** The earliest next scheduled sync of the connections used. */
  nextCheckAt: z.iso.datetime().optional(),
};
/**
 * One source of a widget that combines sources (ADR 0025 section 7, #784):
 * the summary of the rows of one connector ("App Store", "Google Play"),
 * the least fresh of them, named as screens list it.
 */
export const widgetFreshnessSourceSchema = z.object({
  /** The source's short name in the payload's language ("App Store"). */
  source: z.string().min(1).max(60),
  ...freshnessSummaryShape,
});
export type WidgetFreshnessSource = z.infer<typeof widgetFreshnessSourceSchema>;
/**
 * How far a widget's numbers reach (ADR 0025 section 7): the least fresh
 * of the freshness streams its data depends on. Absent for widgets whose
 * connectors report no freshness, which show `updatedAt` as before. Every
 * value comes from stored rows, never the clock; clients word the times
 * themselves, in the viewer's time zone.
 */
export const widgetFreshnessSchema = z.object({
  ...freshnessSummaryShape,
  /**
   * A widget whose rows come from more than one connector (#784): each
   * one's summary, in name order, so screens list every source's day and
   * next time ("App Store up to Nov 17 · next ~9 PM · Google Play up to
   * Nov 11") instead of the least fresh one's only: one per connector,
   * never one left out (bounded at 50). The fields above stay
   * the least fresh, for clients that do not know `sources`.
   */
  sources: z.array(widgetFreshnessSourceSchema).min(2).max(50).optional(),
});
export type WidgetFreshness = z.infer<typeof widgetFreshnessSchema>;
export const dashboardWidgetDataSchema = z.object({
  sourceHealth: z
    .array(
      z.object({
        connectionId: z.uuid(),
        name: z.string(),
        status: z.enum([
          "ok",
          "pending",
          "auth_failed",
          "needs_reauthorization",
          "outage",
          "paused",
        ]),
        lastSuccessAt: z.iso.datetime().nullable(),
      }),
    )
    .optional(),
  scope: z.array(z.string()).optional(),
  status: z.enum(["ok", "no_data", "stale", "outage"]).optional(),
  widgetId: z.uuid(),
  metadata: dashboardMeasureMetadataSchema.nullable(),
  result: modelQueryResponseSchema.nullable(),
  error: z.string().nullable(),
  exclusions: z.array(dashboardFilterExclusionSchema),
  /** ADR 0025: through the model's sources; absent without freshness. */
  freshness: widgetFreshnessSchema.optional(),
  /**
   * A value view with a grouping (a total with its split, #784): the first
   * measure summed over every group, one cell per currency (and unit).
   * Only for a sum or count over a complete result; absent where a total
   * makes no sense, and screens then show the groups alone.
   */
  totals: z.array(modelMeasureCellSchema).max(20).optional(),
});
/**
 * The source warnings of the query a widget's rows, items or states come
 * from (#1023), as a measure result's `warnings` names them:
 * `data_source_not_synced` (SOURCE_NOT_SYNCED_WARNING) when it reads a
 * dataset turned off on its connection, whose rows stop at the day it was
 * turned off. Absent: none. Clients show the codes they know and ignore
 * the others.
 */
export const widgetSourceWarningsSchema = z
  .array(z.string().max(100))
  .max(10)
  .optional();
export const itemsWidgetDataSchema = z.object({
  widgetId: z.uuid(),
  status: z.enum(["ok", "no_data"]),
  /** Newest first. */
  items: z.array(itemsWidgetItemSchema).max(CUSTOM_API_IMAGE_NEWEST_MAX),
  error: z.string().nullable(),
  exclusions: z.array(dashboardFilterExclusionSchema),
  /** ADR 0025: through the model's sources; absent without freshness. */
  freshness: widgetFreshnessSchema.optional(),
  warnings: widgetSourceWarningsSchema,
});
export type ItemsWidgetData = z.infer<typeof itemsWidgetDataSchema>;
/** Matching items per state (`serviceStateCounts`); `rolledBack` counts
 * the ups with the qualifier. */
export const stateWidgetCountsSchema = z.object({
  up: z.number().int().min(0),
  down: z.number().int().min(0),
  failed: z.number().int().min(0),
  building: z.number().int().min(0),
  sleeping: z.number().int().min(0),
  unknown: z.number().int().min(0),
  rolledBack: z.number().int().min(0),
});
export const stateWidgetDataSchema = z.object({
  widgetId: z.uuid(),
  /**
   * "stale": the rows are a last valid snapshot, or a source is overdue
   * (ADR 0025 section 8); screens warn instead of showing the states as
   * current.
   */
  status: z.enum(["ok", "no_data", "stale"]),
  /** Not healthy first (`sortServiceStateItems`), at most the list's limit. */
  items: z.array(stateWidgetItemSchema).max(STATE_LIST_MAX),
  /** Every matching item, also those beyond the limit ("+N more"). */
  total: z.number().int().min(0),
  /** Every matching item per state: the single form's summary and the
   * tone of "+N more". */
  counts: stateWidgetCountsSchema,
  /**
   * Source values no built-in word knows, at most 30 (for the Studio's
   * mapping, whichever rows are shown).
   */
  sourceValues: z
    .array(z.string().max(SERVICE_STATE_VALUE_MAX))
    .max(SERVICE_STATE_OVERRIDES_MAX)
    .default([]),
  error: z.string().nullable(),
  exclusions: z.array(dashboardFilterExclusionSchema),
  /** ADR 0025: through the model's sources; absent without freshness. */
  freshness: widgetFreshnessSchema.optional(),
  warnings: widgetSourceWarningsSchema,
});
export type StateWidgetData = z.infer<typeof stateWidgetDataSchema>;
/**
 * A rows widget's binding (#948, ADR 0032 §7): the rows of a table, or the
 * distinct combinations of a published model's dimensions, as 1–8
 * columns (a table's field ids or a model's dimension ids), sorted by one
 * of them before the limit. Shared filters apply as on a measure widget,
 * by the source's mappings. A field classified `personal` may be shown
 * only when it is in `personalFields` (the Studio's explicit confirmation
 * of that field; without it, `rows_personal_field_unconfirmed`).
 */
/** A confirmed field: `fieldId`, or `<datasetId>:<fieldId>` (#948). */
const rowsPersonalFieldIdSchema = z.string().min(1).max(300);
export const rowsWidgetBindingSchema: z.ZodType<RowsWidgetBinding> =
  z.strictObject({
    source: z.union([
      z.strictObject({ modelId: z.uuid() }),
      z.strictObject({
        /** As a table-bound measure widget's (#947, ADR 0032 §2). */
        table: z.strictObject({
          ref: dataSourceIdSchema,
          version: z.number().int().positive().optional(),
        }),
      }),
    ]),
    columns: z
      .array(
        z.strictObject({
          id,
          /** Shown instead of the field's or dimension's name. */
          label: z.string().trim().min(1).max(60).optional(),
          /** How the column's numbers are shown (#959). */
          format: fieldFormatSchema.optional(),
        }),
      )
      .min(1)
      .max(ROWS_COLUMNS_MAX),
    /** Before the limit; rows without a value come last. */
    sort: z.strictObject({
      columnId: id,
      direction: z.enum(["asc", "desc"]),
    }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(ROWS_LIMIT_MAX)
      .default(ROWS_LIMIT_DEFAULT),
    filter: dataExpressionSchema.optional(),
    exclusions: z.array(dashboardFilterExclusionSchema).max(30).default([]),
    /**
     * The fields classified personal (ADR 0026 §1) the Studio explicitly
     * confirmed to show on screens (ADR 0032 §7): displayed fields (a
     * column's own, a dimension's label, an amount's currency), by field
     * id for a table source and by `<datasetId>:<fieldId>` for a model
     * source, so one dataset's field never confirms another's. Every
     * personal field a column shows must be here.
     */
    personalFields: z.array(rowsPersonalFieldIdSchema).max(30).optional(),
    /**
     * A table source: the types of the fields the binding reads, as saved
     * (set by the server), as a table-bound measure widget's
     * (`table_field_changed`).
     */
    fieldTypes: z
      .record(id, z.enum(DATA_TYPES))
      .refine(
        (types) => Object.keys(types).length <= TABLE_BINDING_FIELDS_MAX,
        { message: `at most ${TABLE_BINDING_FIELDS_MAX} fields` },
      )
      .meta({ maxProperties: TABLE_BINDING_FIELDS_MAX })
      .optional(),
  });
/**
 * A rows binding as stored (#948): R1's `allowPersonal`, which the contract
 * no longer accepts, is ignored, so such a widget is refused until someone
 * confirms its personal fields; the next save drops it. For stored values
 * only, never for requests.
 */
export const storedRowsWidgetBindingSchema = z.preprocess((value) => {
  if (value && typeof value === "object" && "allowPersonal" in value) {
    const { allowPersonal: _legacy, ...rest } = value as Record<
      string,
      unknown
    >;
    return rest;
  }
  return value;
}, rowsWidgetBindingSchema);
/** Nothing yet: the binding says what a rows widget shows (#948). */
export const rowsWidgetOptionsSchema = z.object({});
export type RowsWidgetOptions = z.infer<typeof rowsWidgetOptionsSchema>;
/** A rows widget's column as its data names it (#948). */
export const rowsWidgetColumnSchema = z.object({
  id,
  /** The column's label, else its field's or dimension's name. */
  name: z.string(),
  type: z.enum(DATA_TYPES),
  /** The column's format, else its field's; null: by the cells' type. */
  format: fieldFormatSchema.nullable(),
});
/**
 * One row of a rows widget (#948): per column id, a measure cell (its
 * value as grouped, text cut at 200 characters, an amount with its unit
 * and currency), so clients format it with the shared formatter.
 */
export const rowsWidgetRowSchema = z.object({
  cells: z.record(id, modelMeasureCellSchema),
});
export const rowsWidgetDataSchema = z.object({
  widgetId: z.uuid(),
  /**
   * "outage": the query failed (`error` says why); a table source has no
   * last valid result to fall back on (ADR 0032 §6). "stale": a model's
   * last valid snapshot, or a source is overdue.
   */
  status: z.enum(["ok", "no_data", "stale", "outage"]),
  /** The source's connections and their health, as a measure widget's. */
  sourceHealth: dashboardWidgetDataSchema.shape.sourceHealth,
  columns: z.array(rowsWidgetColumnSchema).max(ROWS_COLUMNS_MAX),
  /** In the binding's sort, at most its limit. */
  rows: z.array(rowsWidgetRowSchema).max(ROWS_LIMIT_MAX),
  /** Every matching row (or combination), also those beyond the limit. */
  totalRows: z.number().int().min(0),
  /**
   * The rows are distinct combinations of the columns' values, not the
   * table's rows: a model, or a table without keys that fit (the Studio
   * says so).
   */
  distinct: z.boolean(),
  error: z.string().nullable(),
  /**
   * With `rows_personal_field_unconfirmed`: the columns that show a field
   * classified personal, so the Studio can name them (#948 review).
   * Dashboard data only; device payloads never carry it.
   */
  personalColumns: z.array(id).max(ROWS_COLUMNS_MAX).optional(),
  /**
   * With `rows_personal_field_unconfirmed`: the personal displayed fields
   * not in `personalFields`, which a confirmation adds (#948 review), as
   * `personalFields` names them.
   */
  personalFieldIds: z.array(rowsPersonalFieldIdSchema).max(30).optional(),
  /** The same fields per column (column id: field ids). */
  personalColumnFields: z
    .record(id, z.array(rowsPersonalFieldIdSchema).max(3))
    .optional(),
  exclusions: z.array(dashboardFilterExclusionSchema),
  /** ADR 0025: through the source's datasets; absent without freshness. */
  freshness: widgetFreshnessSchema.optional(),
  /**
   * When the rows must no longer be shown (#539, ADR 0022): the earliest
   * retention deadline of the data they were read from, as a measure
   * result's `expiresAt`. Absent: none.
   */
  expiresAt: z.iso.datetime().optional(),
  warnings: widgetSourceWarningsSchema,
});
export type RowsWidgetData = z.infer<typeof rowsWidgetDataSchema>;
export const dashboardDataResponseSchema = z.object({
  widgets: z.array(dashboardWidgetDataSchema),
  /** Latest-items widgets' data (#810). */
  items: z.array(itemsWidgetDataSchema).max(48).default([]),
  /** State widgets' data (#875). */
  states: z.array(stateWidgetDataSchema).max(48).default([]),
  /** Rows widgets' data (#948). */
  rows: z.array(rowsWidgetDataSchema).max(48).default([]),
  values: dashboardFilterValuesSchema,
});
export const publishedModelCatalogSchema = z.object({
  models: z.array(
    dashboardMeasureMetadataSchema.extend({
      dimensions: z.array(
        dashboardMeasureMetadataSchema.shape.dimensions.element.extend({
          /**
           * The table and field the dimension reads (#947): the Studio
           * proposes a shared filter's table mapping when a widget binds
           * that table (ADR 0032 §4). Schema metadata of this catalogue
           * only: widget data and device payloads never carry it.
           */
          datasetId: dataSourceIdSchema.optional(),
          fieldId: id.optional(),
          /**
           * The fields of `datasetId` a rows widget's column shows for the
           * dimension (#948 review): its own, its label and an amount's
           * currency; the Studio checks their current classification.
           */
          displayedFieldIds: z.array(id).max(3).optional(),
          /**
           * Whether any of them is classified personal in the published
           * schema (ADR 0026 §1): a rows widget then asks before showing
           * the dimension on screens (ADR 0032 §7).
           */
          personal: z.boolean().optional(),
          /** Which of `displayedFieldIds` are personal as published. */
          personalFieldIds: z.array(id).max(3).optional(),
        }),
      ),
    }),
  ),
});
export const dashboardMeasurePreviewSchema = z.strictObject({
  filters: dashboardDataFiltersSchema,
  values: dashboardFilterValuesSchema.default({}),
  widgets: z
    .array(
      z.strictObject({
        id: z.uuid(),
        binding: measureWidgetBindingSchema,
        options: measureWidgetOptionsSchema,
        /** The scope of the widget's slide (#707); missing: none. */
        scope: slideFilterScopeSchema.optional(),
      }),
    )
    .max(48),
  /** Unsaved latest-items widgets (#810). */
  items: z
    .array(
      z.strictObject({
        id: z.uuid(),
        binding: itemsWidgetBindingSchema,
        options: itemsWidgetOptionsSchema,
        scope: slideFilterScopeSchema.optional(),
      }),
    )
    .max(48)
    .default([]),
  /** Unsaved state widgets (#875). */
  states: z
    .array(
      z.strictObject({
        id: z.uuid(),
        binding: stateWidgetBindingSchema,
        options: stateWidgetOptionsSchema,
        scope: slideFilterScopeSchema.optional(),
      }),
    )
    .max(48)
    .default([]),
  /** Unsaved rows widgets (#948). */
  rows: z
    .array(
      z.strictObject({
        id: z.uuid(),
        binding: rowsWidgetBindingSchema,
        options: rowsWidgetOptionsSchema.prefault({}),
        scope: slideFilterScopeSchema.optional(),
      }),
    )
    .max(48)
    .default([]),
});
export type DashboardWidgetData = z.infer<typeof dashboardWidgetDataSchema>;
export type DashboardDataResponse = z.infer<typeof dashboardDataResponseSchema>;
export type PublishedModelCatalog = z.infer<typeof publishedModelCatalogSchema>;
export const dashboardDimensionValuesInputSchema = z.strictObject({
  search: z.string().max(200).default(""),
  offset: z
    .number()
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER)
    .default(0),
  limit: z.number().int().min(1).max(1000).default(100),
});
/**
 * A table field's values for a shared filter mapped to it (#947): the
 * table as a table-bound widget reads it, searched and paged alike. Either
 * any table's field (`table`, `fieldId`: needs `data:preview`, as for
 * editing), or the table field a saved dashboard's filter maps to
 * (`dashboardId`, `filterId`: what viewers browse, as
 * `dashboards/:id/filters/:filterId/values` answers it, #1007).
 */
export const dashboardTableValuesInputSchema = z.union([
  dashboardDimensionValuesInputSchema.extend({
    table: z.strictObject({
      ref: dataSourceIdSchema,
      version: z.number().int().positive().optional(),
    }),
    fieldId: id,
  }),
  dashboardDimensionValuesInputSchema.extend({
    dashboardId: z.uuid(),
    filterId: id,
  }),
]);
export const dashboardDimensionValuesResponseSchema = z.object({
  values: z.array(scalar).max(1000),
  labels: z.array(z.string()).max(1000).optional(),
  total: z.number().int().nonnegative(),
  offset: z.number().int().nonnegative(),
});
