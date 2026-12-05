import { and, desc, eq, inArray } from "drizzle-orm";
import type {
  ConnectionDataset,
  ConnectionDatasetImpact,
} from "@netrics/contracts";
import type { ConnectorRegistry } from "@netrics/connector-runtime";
import {
  datasetSelection,
  isOptionalDataset,
  type ConnectorManifest,
} from "@netrics/connector-sdk";
import {
  findConnection,
  insertAuditEvent,
  lockWorkspaceIngestion,
  removeConnectionDatasetData,
  schema,
  setConnectionDisabledDatasets,
  withWorkspace,
  type Database,
  type Transaction,
} from "@netrics/database";

import { connectorFor } from "../custom-api/connectors.js";
import {
  collectSourceDatasetImpact,
  loadImpactGraph,
  redactSourceDatasetImpact,
} from "../data/impact.js";
import type { Actor, Result } from "./service.js";

// Which datasets a connection syncs (#964): every declared dataset, less
// the optional ones (`optionalDatasets`, SDK 0.2.28) a person turned off.

type Manifest = Pick<
  ConnectorManifest,
  "datasets" | "optionalDatasets" | "metrics"
>;

/**
 * Why a choice of datasets to turn off is refused, or null: every key is
 * a declared, optional dataset, and a connector without metrics keeps at
 * least one dataset on (it would sync nothing).
 */
export function datasetChoiceProblem(
  manifest: Manifest,
  disabled: readonly string[],
): string | null {
  const declared = (manifest.datasets ?? []).map((dataset) => dataset.key);
  if (disabled.some((key) => !declared.includes(key)))
    return "connection_dataset_unknown";
  if (disabled.some((key) => !isOptionalDataset(manifest, key)))
    return "connection_dataset_required";
  if (
    manifest.metrics.length === 0 &&
    declared.length > 0 &&
    declared.every((key) => disabled.includes(key))
  )
    return "connection_datasets_empty";
  return null;
}

/**
 * The connection's stored source datasets, by key, and whether each has
 * rows to read now: its current generation holds rows and has not expired
 * (retention may have removed what it once had).
 */
async function storedDatasets(
  tx: Transaction,
  workspaceId: string,
  connectionId: string,
  now: Date = new Date(),
): Promise<Map<string, { id: string; hasData: boolean }>> {
  const rows = await tx
    .select({ id: schema.dataDatasets.id, key: schema.dataDatasets.key })
    .from(schema.dataDatasets)
    .where(
      and(
        eq(schema.dataDatasets.workspaceId, workspaceId),
        eq(schema.dataDatasets.connectionId, connectionId),
        eq(schema.dataDatasets.kind, "source"),
      ),
    );
  const stored = new Map<string, { id: string; hasData: boolean }>();
  for (const row of rows) {
    const [current] = await tx
      .select({
        rowCount: schema.dataGenerations.rowCount,
        expiresAt: schema.dataGenerations.expiresAt,
      })
      .from(schema.dataGenerations)
      .where(
        and(
          eq(schema.dataGenerations.workspaceId, workspaceId),
          eq(schema.dataGenerations.datasetId, row.id),
        ),
      )
      .orderBy(desc(schema.dataGenerations.sequence))
      .limit(1);
    stored.set(row.key, {
      id: row.id,
      hasData:
        current !== undefined &&
        current.rowCount > 0 &&
        (current.expiresAt === null || current.expiresAt > now),
    });
  }
  return stored;
}

export function presentConnectionDatasets(
  manifest: Manifest,
  disabled: readonly string[],
  stored: ReadonlyMap<string, { id: string; hasData: boolean }>,
): ConnectionDataset[] {
  const { off } = datasetSelection(manifest, disabled);
  return (manifest.datasets ?? []).map((dataset) => ({
    key: dataset.key,
    name: dataset.name,
    optional: isOptionalDataset(manifest, dataset.key),
    enabled: !off.includes(dataset.key),
    sourceId: stored.get(dataset.key)?.id ?? null,
    hasData: stored.get(dataset.key)?.hasData ?? false,
  }));
}

export interface ConnectionDatasetsServiceDeps {
  db: Database;
  registry: ConnectorRegistry;
}

type DatasetsResult = Result<ConnectionDataset[]>;
/** Removing a dataset's data is refused (409) while it is on (#1023). */
type RemoveDataResult =
  | DatasetsResult
  | { ok: false; status: 409; error: "connection_dataset_enabled" };

export function createConnectionDatasetsService(
  deps: ConnectionDatasetsServiceDeps,
) {
  const manifestOf = (connection: Parameters<typeof connectorFor>[1]) =>
    connectorFor(deps.registry, connection)?.manifest;

  return {
    /** The connection's datasets with their switches. */
    get(actor: Actor, connectionId: string): Promise<DatasetsResult> {
      return withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        async (tx): Promise<DatasetsResult> => {
          const connection = await findConnection(
            tx,
            actor.workspaceId,
            connectionId,
          );
          if (!connection)
            return { ok: false, status: 404, error: "connection_not_found" };
          const manifest = manifestOf(connection) ?? {
            datasets: [],
            metrics: [],
          };
          return {
            ok: true,
            value: presentConnectionDatasets(
              manifest,
              connection.row.disabledDatasets,
              await storedDatasets(tx, actor.workspaceId, connectionId),
            ),
          };
        },
      );
    },

    /**
     * Replaces the datasets turned off. The next sync reads only the ones
     * on; one turned on again is backfilled after its next sync.
     */
    set(
      actor: Actor,
      connectionId: string,
      disabled: readonly string[],
    ): Promise<DatasetsResult> {
      return withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        async (tx): Promise<DatasetsResult> => {
          // The connection row first, then its pin (#964 review): a custom
          // API version update holds this lock while it moves the pin, so
          // the choice is checked against the version it will apply to.
          await tx
            .select({ id: schema.connections.id })
            .from(schema.connections)
            .where(
              and(
                eq(schema.connections.workspaceId, actor.workspaceId),
                eq(schema.connections.id, connectionId),
              ),
            )
            .for("update");
          const connection = await findConnection(
            tx,
            actor.workspaceId,
            connectionId,
          );
          if (!connection)
            return { ok: false, status: 404, error: "connection_not_found" };
          const manifest = manifestOf(connection);
          if (!manifest)
            return {
              ok: false,
              status: 400,
              error: "connection_dataset_unknown",
            };
          const problem = datasetChoiceProblem(manifest, disabled);
          if (problem) return { ok: false, status: 400, error: problem };
          const saved = await setConnectionDisabledDatasets(tx, {
            workspaceId: actor.workspaceId,
            connectionId,
            disabled,
          });
          if (!saved)
            return { ok: false, status: 404, error: "connection_not_found" };
          const next = [...new Set(disabled)].sort();
          const turnedOff = next.filter((key) => !saved.previous.includes(key));
          const turnedOn = saved.previous.filter((key) => !next.includes(key));
          if (turnedOff.length || turnedOn.length)
            await insertAuditEvent(tx, {
              workspaceId: actor.workspaceId,
              actorUserId: actor.callerId,
              action: "connection.datasets_updated",
              target: connectionId,
              metadata: {
                connectorId: connection.row.connectorId,
                disabled: next,
                turnedOff,
                turnedOn,
              },
            });
          return {
            ok: true,
            value: presentConnectionDatasets(
              manifest,
              next,
              await storedDatasets(tx, actor.workspaceId, connectionId),
            ),
          };
        },
      );
    },

    /**
     * Removes the stored data of a dataset turned off (#1023): its rows,
     * the reports staged for it and results derived from them, at once
     * instead of by retention. The dataset stays; turned on again, it
     * catches up like a new one. Refused while it is on.
     */
    removeData(
      actor: Actor,
      connectionId: string,
      key: string,
    ): Promise<RemoveDataResult> {
      return withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        async (tx): Promise<RemoveDataResult> => {
          // As connection retention: the workspace's ingestion lock, then
          // the connection row, so no page of the dataset is ingested
          // while its data goes, and the switch cannot turn on meanwhile.
          await lockWorkspaceIngestion(tx, actor.workspaceId);
          await tx
            .select({ id: schema.connections.id })
            .from(schema.connections)
            .where(
              and(
                eq(schema.connections.workspaceId, actor.workspaceId),
                eq(schema.connections.id, connectionId),
              ),
            )
            .for("update");
          const connection = await findConnection(
            tx,
            actor.workspaceId,
            connectionId,
          );
          if (!connection)
            return { ok: false, status: 404, error: "connection_not_found" };
          const manifest = manifestOf(connection);
          if (!manifest?.datasets?.some((dataset) => dataset.key === key))
            return {
              ok: false,
              status: 400,
              error: "connection_dataset_unknown",
            };
          const disabled = connection.row.disabledDatasets;
          // What the worker takes as turned off (an optional dataset only).
          if (!datasetSelection(manifest, disabled).off.includes(key))
            return {
              ok: false,
              status: 409,
              error: "connection_dataset_enabled",
            };
          const stored = await storedDatasets(
            tx,
            actor.workspaceId,
            connectionId,
          );
          const removed = await removeConnectionDatasetData(tx, {
            workspaceId: actor.workspaceId,
            connectionId,
            key,
          });
          if (!removed)
            return {
              ok: false,
              status: 409,
              error: "connection_dataset_enabled",
            };
          await insertAuditEvent(tx, {
            workspaceId: actor.workspaceId,
            actorUserId: actor.callerId,
            action: "connection.dataset_data_removed",
            target: connectionId,
            metadata: {
              connectorId: connection.row.connectorId,
              key,
              hadData: stored.get(key)?.hasData ?? false,
            },
          });
          return {
            ok: true,
            value: presentConnectionDatasets(
              manifest,
              disabled,
              await storedDatasets(tx, actor.workspaceId, connectionId),
            ),
          };
        },
      );
    },

    /**
     * What reads the given datasets of the connection, before they are
     * turned off (#964). Workspace-wide; lists what the caller may open
     * and counts the rest.
     */
    impact(
      actor: Actor,
      connectionId: string,
      keys: readonly string[],
      may: { data: boolean; dashboards: boolean; screens: boolean },
    ): Promise<Result<ConnectionDatasetImpact>> {
      return withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        async (tx): Promise<Result<ConnectionDatasetImpact>> => {
          const connection = await findConnection(
            tx,
            actor.workspaceId,
            connectionId,
          );
          if (!connection)
            return { ok: false, status: 404, error: "connection_not_found" };
          const declared = (manifestOf(connection)?.datasets ?? []).map(
            (dataset) => dataset.key,
          );
          if (keys.some((key) => !declared.includes(key)))
            return {
              ok: false,
              status: 400,
              error: "connection_dataset_unknown",
            };
          const ids = (
            await tx
              .select({ id: schema.dataDatasets.id })
              .from(schema.dataDatasets)
              .where(
                and(
                  eq(schema.dataDatasets.workspaceId, actor.workspaceId),
                  eq(schema.dataDatasets.connectionId, connectionId),
                  eq(schema.dataDatasets.kind, "source"),
                  inArray(schema.dataDatasets.key, [...keys]),
                ),
              )
          ).map((row) => row.id);
          const impact = ids.length
            ? collectSourceDatasetImpact(
                await loadImpactGraph(tx, actor.workspaceId),
                ids,
              )
            : { preparations: [], models: [], dashboards: [], screens: [] };
          return {
            ok: true,
            value: {
              keys: [...keys],
              ...redactSourceDatasetImpact(impact, may),
            },
          };
        },
      );
    },
  };
}
