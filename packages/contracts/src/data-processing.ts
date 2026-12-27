import {
  sourceDatasetAuthoringSchema,
  sourceDatasetSchema,
  datasetRecordSchema,
} from "@netrics/connector-sdk";
import { z } from "zod";
import {
  DATA_TYPES,
  DATA_FUNCTIONS,
  MODEL_WINDOW_LIMITS,
  TIME_GRAINS,
  type DataExpression,
  type PreparationNode,
  type PreparationGraph,
  type SemanticModelDefinition,
} from "@netrics/domain";

import { fieldFormatSchema } from "./field-format.js";
import { projectFilterQuerySchema } from "./project-filter.js";

const id = z
  .string()
  .regex(/^[a-z][a-z0-9_.-]{0,99}$/)
  .refine((v) => !["constructor", "prototype", "__proto__"].includes(v));
export const dataSourceIdSchema = z.string().min(1).max(240);
/**
 * The warning of a preview or query that reads a connection's source
 * dataset whose history may be incomplete (#635): a backfill of the
 * connection waits or runs, or none has read the dataset at its current
 * schema version yet (e.g. a connector update added it). Earlier days may
 * be missing until the backfill finishes; the connection page says more.
 */
export const SOURCE_HISTORY_INCOMPLETE_WARNING = "source_history_incomplete";
/**
 * The warning of a preview or query that reads a connection's source
 * dataset turned off on the connection (#964): it is not synced any more,
 * so its stored rows are all there is and stop at the day it was turned
 * off. Also the error code (409) of a read of one that never stored rows.
 */
export const SOURCE_NOT_SYNCED_WARNING = "data_source_not_synced";
/**
 * Warning codes of a preview or query result. Clients show the codes they
 * know and count the others.
 */
const dataWarningsSchema = z
  .array(z.string())
  .describe(
    `Warning codes, e.g. data_source_pending, retained_source_history_incomplete, ${SOURCE_NOT_SYNCED_WARNING} for a dataset turned off on its connection, or ${SOURCE_HISTORY_INCOMPLETE_WARNING} while a source's history is still loading or incomplete (a backfill waits, runs, or has not read it yet). Clients show the codes they know and count the others.`,
  );
export const dataFieldViewSchema = z.object({
  id,
  name: z.string().min(1).max(100),
  type: z.enum(DATA_TYPES),
  nullable: z.boolean(),
  unit: z.string().min(1).max(100).optional(),
  currencyField: id.optional(),
  scale: z.number().int().min(0).max(18).optional(),
  role: z
    .enum(["image"])
    .optional()
    .describe(
      'Presentation role of a string field. "image": the value is an image URL (dataset contract v1, SDK 0.2.17).',
    ),
  format: fieldFormatSchema
    .optional()
    .describe(
      "How a numeric field's values are shown (presentation only, SDK 0.2.27, ADR 0032 §8).",
    ),
  classification: z
    .enum(["public", "internal", "personal"])
    .optional()
    .describe(
      'How the dataset schema classifies the field (ADR 0026 section 1). A rows widget shows a "personal" field on screens only after the Studio\'s explicit confirmation (ADR 0032 section 7).',
    ),
});
const literal = z.strictObject({
  kind: z.literal("literal"),
  type: z.enum(DATA_TYPES),
  value: z.unknown(),
  unit: z.string().min(1).max(100).optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
});
const reference = z.strictObject({ kind: z.literal("field"), fieldId: id });
/** Finite schema expansion bounds nesting before any recursive parse can overflow. */
function expression(level: number): z.ZodType<DataExpression> {
  const result = level
    ? z.discriminatedUnion("kind", [
        reference,
        literal,
        z.strictObject({
          kind: z.literal("call"),
          fn: z.enum(DATA_FUNCTIONS),
          args: z
            .array(expression(level - 1))
            .min(1)
            .max(20),
        }),
      ])
    : z.discriminatedUnion("kind", [reference, literal]);
  return result.meta({ id: "DataExpressionDepth" + level });
}
export const dataExpressionSchema = expression(16);
const aggregate = z.strictObject({
  id,
  name: z.string().min(1).max(100),
  op: z.enum([
    "sum",
    "count",
    "distinct_count",
    "avg",
    "min",
    "max",
    "last",
    "any",
    "all",
  ]),
  fieldId: id.optional(),
  orderBy: id.optional(),
  filter: dataExpressionSchema.optional(),
});
const input = { id, input: id };
export const preparationNodeSchema: z.ZodType<PreparationNode> =
  z.discriminatedUnion("type", [
    z.strictObject({
      id,
      type: z.literal("source"),
      datasetId: dataSourceIdSchema,
    }),
    z.strictObject({
      ...input,
      type: z.literal("select"),
      fields: z.array(id).min(1).max(100),
    }),
    z.strictObject({
      ...input,
      type: z.literal("rename"),
      names: z.record(id, z.string().min(1).max(100)),
    }),
    z.strictObject({
      ...input,
      type: z.literal("filter"),
      expression: dataExpressionSchema,
    }),
    z.strictObject({
      ...input,
      type: z.literal("calculate"),
      fieldId: id,
      name: z.string().min(1).max(100),
      expression: dataExpressionSchema,
    }),
    z.strictObject({
      ...input,
      type: z.literal("cast"),
      fieldId: id,
      to: z.enum(DATA_TYPES),
      onError: z.enum(["reject", "null"]),
      /** Read text as people write it (#958): separators, words, local dates. */
      read: z
        .strictObject({
          decimalSeparator: z.enum([".", ","]).optional(),
          dateOrder: z.enum(["dmy", "mdy"]).optional(),
        })
        .optional(),
    }),
    z.strictObject({
      ...input,
      type: z.literal("replace"),
      fieldId: id,
      from: z.unknown(),
      to: z.unknown(),
    }),
    z.strictObject({
      ...input,
      type: z.literal("deduplicate"),
      keys: z.array(id).min(1).max(10),
      keep: z.enum(["first", "last"]),
    }),
    z.strictObject({
      id,
      type: z.literal("append"),
      inputs: z.array(id).min(2).max(20),
      columnMappings: z.record(id, z.record(id, id)).optional(),
    }),
    z.strictObject({
      id,
      type: z.literal("join"),
      left: id,
      right: id,
      keys: z
        .array(z.strictObject({ left: id, right: id }))
        .min(1)
        .max(10),
      mode: z.enum(["inner", "left"]),
      cardinality: z.enum(["many_to_one", "one_to_one"]),
      rightPrefix: z.string().regex(/^[a-z][a-z0-9_.-]{0,49}$/),
      rightNamePrefix: z.string().max(100).optional(),
    }),
    z.strictObject({
      ...input,
      type: z.literal("group"),
      keys: z.array(id).max(10),
      aggregates: z.array(aggregate).min(1).max(50),
    }),
    /** Presentation only (#959): sets a numeric field's format; null clears it. */
    z.strictObject({
      ...input,
      type: z.literal("format"),
      fieldId: id,
      format: fieldFormatSchema.nullable(),
    }),
  ]);
export const preparationGraphSchema: z.ZodType<PreparationGraph> =
  z.strictObject({
    version: z.literal(1),
    nodes: z.array(preparationNodeSchema).min(1).max(100),
    outputs: z.array(id).min(1).max(20),
  });
const binding = z.strictObject({ datasetId: dataSourceIdSchema, fieldId: id });
/** Per-unit length bounds; the total lookback limit needs the model, so the domain checks it. */
const windowLength = <U extends keyof typeof MODEL_WINDOW_LIMITS>(unit: U) =>
  z.strictObject({
    unit: z.literal(unit),
    length: z.number().int().min(1).max(MODEL_WINDOW_LIMITS[unit]),
  });
const modelWindowSchema = z.discriminatedUnion("unit", [
  windowLength("day"),
  windowLength("week"),
  windowLength("month"),
]);
const modelOffsetSchema = z.discriminatedUnion("unit", [
  windowLength("day"),
  windowLength("week"),
  windowLength("month"),
  windowLength("year"),
  windowLength("range"),
]);
export const semanticModelDefinitionSchema: z.ZodType<SemanticModelDefinition> =
  z.strictObject({
    version: z.literal(1),
    datasets: z.array(dataSourceIdSchema).min(1).max(100),
    relationships: z
      .array(
        z.strictObject({
          id,
          from: binding,
          to: binding,
          cardinality: z.enum(["many_to_one", "one_to_one"]),
        }),
      )
      .max(100),
    dimensions: z
      .array(
        z.strictObject({
          id,
          name: z.string().min(1).max(100),
          datasetId: dataSourceIdSchema,
          fieldId: id,
          labelFieldId: id.optional(),
          timeAlignment: z.enum(["reporting_date", "instant"]).optional(),
        }),
      )
      .max(100),
    measures: z
      .array(
        z.discriminatedUnion("kind", [
          z.strictObject({
            id,
            name: z.string().min(1).max(100),
            kind: z.literal("aggregate"),
            requiredDimensions: z.array(id).max(10).optional(),
            format: fieldFormatSchema.optional(),
            datasetId: dataSourceIdSchema,
            aggregate,
          }),
          z.strictObject({
            id,
            name: z.string().min(1).max(100),
            kind: z.literal("formula"),
            requiredDimensions: z.array(id).max(10).optional(),
            format: fieldFormatSchema.optional(),
            expression: dataExpressionSchema,
          }),
          z.strictObject({
            id,
            name: z.string().min(1).max(100),
            kind: z.literal("rolling"),
            requiredDimensions: z.array(id).max(10).optional(),
            format: fieldFormatSchema.optional(),
            baseMeasureId: id,
            timeDimensionId: id,
            window: modelWindowSchema,
          }),
          z.strictObject({
            id,
            name: z.string().min(1).max(100),
            kind: z.literal("period_offset"),
            requiredDimensions: z.array(id).max(10).optional(),
            format: fieldFormatSchema.optional(),
            baseMeasureId: id,
            timeDimensionId: id,
            offset: modelOffsetSchema,
            output: z.enum(["value", "change", "percent_change"]),
          }),
        ]),
      )
      .min(1)
      .max(100),
  });
export const dataSourceViewSchema = z.object({
  id: dataSourceIdSchema,
  name: z.string(),
  kind: z.enum(["source", "observations", "prepared", "manual", "resources"]),
  fields: z.array(dataFieldViewSchema),
  generationId: z.string().nullable(),
  rowCount: z.number().int().nonnegative().nullable(),
  schemaVersion: z.number().int().positive(),
  aggregated: z.boolean(),
  expiresAt: z.iso.datetime().nullable(),
  connectionId: z.uuid().nullable(),
  /** Listed, but larger than the workspace query row budget can load. */
  rowLimitExceeded: z.boolean().optional(),
  /**
   * A dataset's declared reporting field (ADR 0026 section 4): the date a
   * table-bound widget's own period reads unless it names another (#947).
   */
  reportingFieldId: id.optional(),
});
/**
 * GET data/sources: the project filter, or `connection` for one
 * connection's datasets alone (its page, #834 review).
 */
export const dataSourcesQuerySchema = projectFilterQuerySchema.extend({
  connection: z.uuid().optional(),
});
export type DataSourcesQuery = z.infer<typeof dataSourcesQuerySchema>;
export const dataSourcesResponseSchema = z.object({
  sources: z.array(dataSourceViewSchema),
  /** The legacy observation catalog had more entries than the listing returns. */
  truncated: z.boolean().optional(),
});
export const dataPreviewResponseSchema = z.object({
  fields: z.array(dataFieldViewSchema),
  rows: z.array(z.record(z.string(), z.unknown())).max(100),
  truncated: z.boolean(),
  warnings: dataWarningsSchema,
});
const draftContextSchema = z.strictObject({
  id: z.uuid(),
  version: z.number().int().positive(),
});
export const dataPreviewRequestSchema = z.strictObject({
  sourceId: dataSourceIdSchema,
  limit: z.number().int().min(1).max(100).optional(),
  preparationDraft: draftContextSchema.optional(),
});
export const dataDraftInputsQuerySchema = z.strictObject({
  version: z.coerce.number().int().positive(),
});
export const dataHistoryQuerySchema = z.strictObject({
  beforeVersion: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export const dataHistoryResponseSchema = z.object({
  versions: z
    .array(
      z.object({
        version: z.number().int().positive(),
        createdAt: z.iso.datetime(),
        active: z.boolean(),
        /**
         * A preparation version's outputs with their fields, by output
         * node (#947): what a widget that pins the version reads.
         */
        outputs: z
          .record(z.string(), z.array(dataFieldViewSchema).max(1000))
          .optional(),
      }),
    )
    .max(50),
  nextBeforeVersion: z.number().int().positive().nullable(),
});
export const dataRestoreRequestSchema = z.strictObject({
  version: z.number().int().positive(),
  publishedVersion: z.number().int().positive(),
});
export const preparationInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  graph: preparationGraphSchema,
  version: z.number().int().positive().optional(),
  adoptLatestInputs: z.boolean().optional(),
  /** The project a new item starts in; ignored when saving a draft. */
  projectId: z.uuid().nullable().optional(),
});
export const modelInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  definition: semanticModelDefinitionSchema,
  version: z.number().int().positive().optional(),
  adoptLatestInputs: z.boolean().optional(),
  /** The project a new item starts in; ignored when saving a draft. */
  projectId: z.uuid().nullable().optional(),
});
/** Moves a preparation or model to a project, or to none (null). */
export const dataProjectRequestSchema = z.strictObject({
  projectId: z.uuid().nullable(),
});
export const dataPublishRequestSchema = z.strictObject({
  version: z.number().int().positive(),
});
export const preparationViewSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  graph: preparationGraphSchema,
  projectId: z.uuid().nullable(),
  version: z.number().int().positive(),
  publishedVersion: z.number().int().positive().nullable(),
  restoredFromVersion: z.number().int().positive().nullable().optional(),
  /**
   * Whether the draft differs from its live release by content: definition
   * or inputs, not the name. False when never published (#697).
   */
  hasUnpublishedChanges: z.boolean(),
  /**
   * Whether publishing would pin other versions of the preparations it reads
   * than the live release does (one was published again, or the draft
   * switched inputs). Part of `hasUnpublishedChanges`; editors combine it
   * with their own definition comparison (#697).
   */
  inputsDiffer: z.boolean(),
  updatedAt: z.iso.datetime(),
});
export const preparationResponseSchema = z.object({
  preparation: preparationViewSchema,
});
export const preparationListResponseSchema = z.object({
  preparations: z.array(preparationViewSchema),
});
export const modelViewSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  definition: semanticModelDefinitionSchema,
  projectId: z.uuid().nullable(),
  version: z.number().int().positive(),
  publishedVersion: z.number().int().positive().nullable(),
  restoredFromVersion: z.number().int().positive().nullable().optional(),
  /**
   * Whether the draft differs from its live release by content: definition
   * or inputs, not the name. False when never published (#697).
   */
  hasUnpublishedChanges: z.boolean(),
  /**
   * Whether publishing would pin other versions of the preparations it reads
   * than the live release does (one was published again, or the draft
   * switched inputs). Part of `hasUnpublishedChanges`; editors combine it
   * with their own definition comparison (#697).
   */
  inputsDiffer: z.boolean(),
  updatedAt: z.iso.datetime(),
});
export const modelResponseSchema = z.object({ model: modelViewSchema });
export const modelListResponseSchema = z.object({
  models: z.array(modelViewSchema),
});
export const modelQueryInputSchema = z.strictObject({
  measureIds: z.array(id).min(1).max(50),
  groupBy: z.array(id).max(10),
  /**
   * Per grouped date or timestamp dimension, the calendar bucket it is
   * grouped into (#838, ADR 0028): day, ISO week (Monday) or month, a
   * timestamp's days being the workspace time zone's. The group's value is
   * the bucket's first day, a date.
   */
  groupByGrain: z.record(id, z.enum(TIME_GRAINS)).optional(),
  filter: dataExpressionSchema.optional(),
  limit: z.number().int().min(1).max(1000).optional(),
  offset: z
    .number()
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER)
    .optional(),
  /** Repeat the original query inputs and omit offset when continuing a pinned page. */
  pageToken: z.string().min(1).max(120).optional(),
  /** Opt in on the first published query to retain an immutable page session. */
  pinPages: z.boolean().optional(),
});
export const modelMeasureCellSchema = z.object({
  value: z.unknown(),
  type: z.enum(DATA_TYPES),
  unit: z.string().optional(),
  currency: z.string().optional(),
  status: z.enum(["ok", "missing", "partial"]),
  /**
   * How a widget shows the cell (#959, ADR 0032 §8): the widget's override,
   * else the measure's or its field's format. Dashboard data and screens
   * only; clients that do not know it read `unit` and `currency`, which the
   * server fills where it can (a fixed currency, percent points, a count).
   */
  format: fieldFormatSchema.optional(),
  /** Period-offset measures: the inclusive civil-date interval that was compared. */
  comparedTo: z.object({ from: z.iso.date(), to: z.iso.date() }).optional(),
});
export const modelQueryResponseSchema = z.object({
  filterValueLabels: z
    .array(
      z.object({
        dimensionId: z.string(),
        value: z.unknown(),
        label: z.string(),
      }),
    )
    .optional(),
  /**
   * Filter texts compared with a labelled dimension that are neither one of
   * its values nor one of its display names (#627), with a value or name
   * that differs only in case or spacing. Warning model_filter_value_unknown.
   */
  filterValueNotes: z
    .array(
      z.object({
        dimensionId: z.string(),
        value: z.string(),
        suggestion: z.string().optional(),
      }),
    )
    .optional(),
  pendingSources: z.array(dataSourceIdSchema).optional(),
  receivedAt: z.iso.datetime().nullable().optional(),
  expiresAt: z.iso.datetime().nullable().optional(),
  totalRows: z.number().int().nonnegative().optional(),
  offset: z.number().int().nonnegative().optional(),
  nextPageToken: z.string().max(120).optional(),
  pageExpiresAt: z.iso.datetime().optional(),
  releaseId: z.uuid().nullable(),
  rows: z
    .array(
      z.object({
        dimensions: z.record(z.string(), z.unknown()),
        dimensionLabels: z.record(z.string(), z.string()).optional(),
        measures: z.record(z.string(), modelMeasureCellSchema),
      }),
    )
    .max(1000),
  warnings: dataWarningsSchema,
  operations: z.number().int().nonnegative(),
  provenance: z.array(
    z.object({ datasetId: z.string(), generationId: z.string() }),
  ),
  appliedFilter: dataExpressionSchema.nullable(),
  groupBy: z.array(id),
  stale: z.boolean(),
  error: z.string().optional(),
});
export const modelDefinitionPreviewRequestSchema = z.strictObject({
  definition: semanticModelDefinitionSchema,
  query: modelQueryInputSchema,
  draft: draftContextSchema.optional(),
});
export const parseFormulaRequestSchema = z.strictObject({
  formula: z.string().min(1).max(10000),
  references: z
    .array(z.strictObject({ id, name: z.string().min(1).max(100) }))
    .max(200),
});
export const parseFormulaResponseSchema = z.object({
  expression: dataExpressionSchema,
});

/**
 * What a manual table refuses about its keys (#1170): a key value that is
 * empty or only spaces (400, `fieldId` names the key field) and a key value
 * two rows share (409, `fieldId` and `value` name it). A key of several
 * fields is named by its first field.
 */
export const MANUAL_KEY_ERROR_CODES = {
  invalid: "data_key_invalid",
  notUnique: "data_key_not_unique",
} as const;

/**
 * Whether a manual table's key value counts as not entered: nothing but
 * white space and invisible format characters (zero-width and non-breaking
 * spaces, the byte order mark). The API refuses such a key
 * (`data_key_invalid`) and the reference editor marks it before sending,
 * by this one rule. Storage keeps keys as they are.
 */
export function isBlankKeyValue(value: string): boolean {
  return value.replace(/[\s\p{Cf}]/gu, "") === "";
}

export const manualDatasetInputSchema = z.strictObject({
  // An amount with a currency field needs its unit (#1024).
  definition: sourceDatasetAuthoringSchema.refine(
    (d) => d.mode === "snapshot",
    {
      message: "Manual tables publish complete snapshots",
    },
  ),
  records: z.array(datasetRecordSchema).max(10000),
  generationId: z.uuid().nullable().optional(),
});
export const manualDatasetResponseSchema = z.object({
  datasetId: z.uuid(),
  generationId: z.uuid(),
});

/**
 * Error body of the data routes: `errorResponseSchema` plus where a
 * processing failure happened. `nodeId` is the preparation step whose work
 * failed, `fieldId` the column. Each key is present only when known. (Spelled
 * out here because importing `errorResponseSchema` from the index would be a
 * module cycle.)
 */
export const dataErrorResponseSchema = z.object({
  error: z.string().min(1),
  fieldId: z.string().min(1).max(240).optional(),
  nodeId: z.string().min(1).max(240).optional(),
  /** How many values the error concerns (model_filter_label_several_values). */
  count: z.number().int().positive().optional(),
  /**
   * The entered value the error is about: the key value a manual table
   * holds twice (`data_key_not_unique`, with the key field in `fieldId`).
   * Only the sender's own cell, never another field of a row; shortened
   * with "…" past the limit. Optional: an older server leaves it out.
   */
  value: z.string().max(1024).optional(),
});
export type DataErrorResponse = z.infer<typeof dataErrorResponseSchema>;

export const preparationPreviewResponseSchema = z.object({
  outputs: z.record(
    z.string(),
    z.object({
      fields: z.array(dataFieldViewSchema),
      rows: z.array(z.record(z.string(), z.unknown())).max(100),
      /** More rows follow the returned page. */
      truncated: z.boolean(),
      /**
       * Rows in the step's full result (#950); null while a source is still
       * waiting for its first report. The whole result is computed within
       * the workspace query limits anyway, so the count costs nothing more.
       * Optional: an older server leaves it out.
       */
      rowCount: z.number().int().nonnegative().nullable().optional(),
      /** The first returned row's position in the full result (#950). */
      offset: z.number().int().nonnegative().optional(),
      /**
       * Only when the output is a cast step (#1182): the rows this step
       * itself rejected (a text it could not read, stored empty with "Use
       * an empty value"), with up to 5 of those texts, each at most 120
       * UTF-16 units (string length; cut before a whole character, ending
       * in "…"). Optional: an older server leaves them out. The top-level
       * `rejectedRows` counts every step that dropped or emptied rows.
       */
      rejectedRows: z.number().int().nonnegative().optional(),
      rejectedExamples: z.array(z.string().max(120)).max(5).optional(),
    }),
  ),
  warnings: dataWarningsSchema,
  /** Rows every step of the graph rejected (cast) or dropped (deduplicate). */
  rejectedRows: z.number().int().nonnegative(),
});
export const preparationPreviewRequestSchema = z.strictObject({
  graph: preparationGraphSchema,
  draft: draftContextSchema.optional(),
  /**
   * The page of the sample (#950): rows from `offset`, at most `limit`
   * (default and maximum 100), of each output.
   */
  offset: z
    .number()
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER)
    .optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

export const manualDatasetPageInputSchema = z.strictObject({
  datasetId: z.uuid().optional(),
  generationId: z.uuid().nullable(),
  definition: sourceDatasetAuthoringSchema.refine(
    (definition) => definition.mode === "snapshot",
  ),
  refreshId: z.uuid(),
  page: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  complete: z.boolean(),
  records: z.array(datasetRecordSchema).max(1000),
});
export const manualDatasetPageResponseSchema = z.object({
  datasetId: z.uuid(),
  generationId: z.uuid().nullable(),
});
export const manualDatasetReadInputSchema = z.strictObject({
  generationId: z.uuid().optional(),
  offset: z
    .number()
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER)
    .default(0),
  limit: z.number().int().min(1).max(1000).default(1000),
});
export const manualDatasetReadResponseSchema = z.object({
  definition: sourceDatasetSchema,
  generationId: z.uuid().nullable(),
  records: z.array(datasetRecordSchema).max(1000),
  offset: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
});

/** What an impact check asks about: a preparation, a model or some of a model's measures. */
export const dataImpactTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("preparation"), id: z.uuid() }),
  z.object({ kind: z.literal("model"), id: z.uuid() }),
  z.object({
    kind: z.literal("measure"),
    /** The model. */
    id: z.uuid(),
    measureIds: z.array(id).min(1).max(50),
  }),
]);
export const dataImpactQuerySchema = z.strictObject({
  // repeated ?measureId=a&measureId=b; a single value is coerced to [value]
  measureId: z
    .union([id, z.array(id).min(1).max(50)])
    .optional()
    .transform((v) => (v === undefined ? undefined : [v].flat())),
});
/**
 * What depends on a preparation, model or measure, before it is published
 * (11C). Items the caller may not see are counted in `hidden`, not named.
 */
export const dataImpactResponseSchema = z.object({
  target: dataImpactTargetSchema,
  preparations: z.array(z.object({ id: z.uuid(), name: z.string() })),
  models: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      publishedVersion: z.number().int().positive().nullable(),
      /** Preparation targets only: the target version this model's live release reads; null when it reads none yet. */
      pinnedVersion: z.number().int().positive().nullable(),
    }),
  ),
  measures: z.array(z.object({ modelId: z.uuid(), id, name: z.string() })),
  dashboards: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      widgets: z.array(
        z.object({
          id: z.uuid(),
          type: z.string(),
          title: z.string().nullable(),
        }),
      ),
      /** Bound through a shared filter mapping only (no widget). */
      viaFilter: z.boolean(),
    }),
  ),
  screens: z.array(
    z.object({ id: z.uuid(), name: z.string(), dashboardId: z.uuid() }),
  ),
  hidden: z.object({
    preparations: z.number().int().nonnegative(),
    models: z.number().int().nonnegative(),
    dashboards: z.number().int().nonnegative(),
    screens: z.number().int().nonnegative(),
  }),
  /** Model and measure targets: measures whose draft differs from the live release; null when never published. */
  changedMeasureIds: z.array(id).nullable(),
});
export type DataImpactTarget = z.infer<typeof dataImpactTargetSchema>;
export type DataImpact = z.infer<typeof dataImpactResponseSchema>;

/**
 * What still uses a preparation or model, so it cannot be deleted (#671):
 * the preparations and models that read it, the dashboards that show it
 * (a widget or a shared filter mapping) and the store-template installs it
 * belongs to. Direct users only: removing these is enough. Items the caller
 * may not see are counted in `hidden`, not named.
 */
export const dataUsersSchema = z.object({
  preparations: z.array(z.object({ id: z.uuid(), name: z.string() })),
  models: z.array(z.object({ id: z.uuid(), name: z.string() })),
  dashboards: z.array(z.object({ id: z.uuid(), name: z.string() })),
  storeTemplates: z.array(z.object({ requestId: z.uuid(), name: z.string() })),
  hidden: z.object({
    preparations: z.number().int().nonnegative(),
    models: z.number().int().nonnegative(),
    dashboards: z.number().int().nonnegative(),
  }),
});
export type DataUsers = z.infer<typeof dataUsersSchema>;
/** 409 when a preparation or model to delete is still used. */
export const dataInUseResponseSchema = z.object({
  error: z.literal("data_in_use"),
  usedBy: dataUsersSchema,
});
export type DataInUseResponse = z.infer<typeof dataInUseResponseSchema>;
