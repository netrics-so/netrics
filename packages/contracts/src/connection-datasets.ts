import { z } from "zod";
import { DATASET_LIMITS } from "@netrics/connector-sdk";

import { dataImpactResponseSchema } from "./data-processing.js";

/**
 * Which datasets a connection syncs (#964). A connector declares the
 * datasets a connection may turn off (`optionalDatasets`, SDK 0.2.28); a
 * custom API connection may turn off any of its definition's streams, as
 * long as one stays on. A dataset turned off is not fetched; its stored
 * rows stay readable, and widgets on it say it is not synced.
 */

const datasetKeySchema = z.string().min(1).max(200);

export const connectionDatasetSchema = z.object({
  key: datasetKeySchema,
  /** The dataset's name (a custom API's stream name). */
  name: z.string().min(1),
  /** A connection may turn it off. */
  optional: z.boolean(),
  /** Synced. A required dataset is always on. */
  enabled: z.boolean(),
  /**
   * The stored dataset's data source id, once a sync has written it;
   * null before. What preparations, models and widgets read it by.
   */
  sourceId: z.uuid().nullable(),
  /** Stored rows exist (they stay readable while it is off). */
  hasData: z.boolean(),
  /**
   * Anything of it is stored (#1023): rows, an older or empty generation,
   * a refresh in progress or a staged report. A dataset turned off can
   * have it removed (`…/datasets/remove-data`).
   */
  removable: z.boolean(),
});
export type ConnectionDataset = z.infer<typeof connectionDatasetSchema>;

export const connectionDatasetsResponseSchema = z.object({
  datasets: z.array(connectionDatasetSchema),
});
export type ConnectionDatasetsResponse = z.infer<
  typeof connectionDatasetsResponseSchema
>;

/**
 * Replaces the datasets turned off. Only optional datasets may be named;
 * datasets left out are on.
 */
export const updateConnectionDatasetsRequestSchema = z.strictObject({
  disabled: z
    .array(datasetKeySchema)
    .max(DATASET_LIMITS.datasets)
    .refine((keys) => new Set(keys).size === keys.length, {
      message: "Dataset keys must be unique",
    }),
});
export type UpdateConnectionDatasetsRequest = z.infer<
  typeof updateConnectionDatasetsRequestSchema
>;

/**
 * Turns one dataset on or off (#1023), against the choice the server has
 * as it applies it: changes made at once (two tabs) never undo each other.
 */
export const toggleConnectionDatasetRequestSchema = z.strictObject({
  key: datasetKeySchema,
  enabled: z.boolean(),
});
export type ToggleConnectionDatasetRequest = z.infer<
  typeof toggleConnectionDatasetRequestSchema
>;

/**
 * Removes the stored data of a dataset turned off (#1023), instead of
 * waiting for retention: its rows, and results derived from them. The
 * dataset stays, so what reads it keeps its binding; turned on again, it
 * catches up like a new dataset. Refused (409) while the dataset is on.
 */
export const removeConnectionDatasetDataRequestSchema = z.strictObject({
  key: datasetKeySchema,
});
export type RemoveConnectionDatasetDataRequest = z.infer<
  typeof removeConnectionDatasetDataRequestSchema
>;

/** `?key=a&key=b`: the datasets that would be turned off. */
export const connectionDatasetImpactQuerySchema = z.strictObject({
  key: z
    .union([datasetKeySchema, z.array(datasetKeySchema).min(1).max(20)])
    .transform((value) => [value].flat()),
});

/**
 * What reads the given datasets of a connection, before they are turned
 * off: the preparations and models that read them (directly or through
 * another preparation), and the dashboards and screens that show them.
 * Items the caller may not see are counted in `hidden`, not named.
 */
export const connectionDatasetImpactResponseSchema = dataImpactResponseSchema
  .omit({ target: true, measures: true, changedMeasureIds: true })
  .extend({
    /** The datasets asked about. */
    keys: z.array(datasetKeySchema),
  });
export type ConnectionDatasetImpact = z.infer<
  typeof connectionDatasetImpactResponseSchema
>;
