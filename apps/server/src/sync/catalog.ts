import type { ConnectorManifest } from "@netrics/connector-sdk";
import type { ConnectorRegistry } from "@netrics/connector-runtime";
import type { Database } from "@netrics/database";
import { schema, setConnectionPollInterval } from "@netrics/database";
import { CUSTOM_API_CONNECTOR_ID } from "@netrics/connectors/custom-api";
import { sql } from "drizzle-orm";

import { DEFAULT_CUSTOM_API_MIN_REFRESH_MINUTES } from "../connections/sync-interval.js";

/**
 * Upserts one connector's catalog rows (connectors + metric_definitions) from
 * its manifest. Installation-level tables: written only by `migrate` (owner
 * role) when a deployment starts; the app role may only read them (#36).
 * Idempotent: conflicts refresh version/manifest/definition columns.
 */
export async function upsertConnectorCatalog(
  db: Pick<Database, "insert">,
  manifest: ConnectorManifest,
): Promise<void> {
  await db
    .insert(schema.connectors)
    .values({
      id: manifest.id,
      version: manifest.version,
      manifest: { ...manifest },
    })
    .onConflictDoUpdate({
      target: schema.connectors.id,
      set: {
        version: manifest.version,
        manifest: { ...manifest },
        updatedAt: new Date(),
      },
    });
  for (const metric of manifest.metrics) {
    await db
      .insert(schema.metricDefinitions)
      .values({
        connectorId: manifest.id,
        key: metric.key,
        name: metric.name,
        description: metric.description,
        kind: metric.kind,
        unit: metric.unit,
        granularity: metric.granularity,
        dimensions: [...metric.dimensions],
        aggregations: [...metric.aggregations],
        better: metric.better ?? "higher",
        role: metric.role ?? "primary",
      })
      .onConflictDoUpdate({
        target: [
          schema.metricDefinitions.connectorId,
          schema.metricDefinitions.key,
        ],
        set: {
          name: metric.name,
          description: metric.description,
          kind: metric.kind,
          unit: metric.unit,
          granularity: metric.granularity,
          dimensions: [...metric.dimensions],
          aggregations: [...metric.aggregations],
          better: metric.better ?? "higher",
          role: metric.role ?? "primary",
        },
      });
  }
}

/**
 * Syncs the installation-level connector catalog from the deployed bundle's
 * manifests, then reconciles every connection's effective sync interval
 * with it (#962). Runs in `migrate` (every deploy/upgrade, and every
 * `docker compose up`) and in test setup.
 */
export async function syncCatalog(
  db: Database,
  registry: ConnectorRegistry,
  options: {
    /** NETRICS_CUSTOM_API_MIN_REFRESH_MINUTES; default 15. */
    customApiMinRefreshMinutes?: number;
  } = {},
): Promise<void> {
  for (const { manifest } of registry.list()) {
    await upsertConnectorCatalog(db, manifest);
  }
  await reconcileSyncIntervals(db, registry, options);
}

/**
 * The effective sync interval of every connection, as the scheduler reads
 * it (connection_state.poll_interval_seconds), reconciled with the bundle
 * and the instance settings before anything is scheduled (#962): the
 * connection's choice, or its default without one, never below the
 * minimum (effectiveSyncInterval). A minimum raised above a choice
 * overrides it (its page says so); lowered again, the choice applies
 * again. Bundled connectors: the manifest's minimum, also the default.
 * Custom APIs: the instance minimum, the pinned definition's interval the
 * default. The next sync moves with the interval as for a change on the
 * connection's page (setConnectionPollInterval).
 */
export async function reconcileSyncIntervals(
  db: Database,
  registry: ConnectorRegistry,
  options: { customApiMinRefreshMinutes?: number } = {},
): Promise<number> {
  // A database migrated only up to an older release (migration tests that
  // sync the catalog first) has nothing to reconcile yet.
  const [ready] = await db.execute<{ ready: boolean }>(sql`
    select exists (
      select 1 from information_schema.columns
      where table_schema = current_schema() and table_name = 'connections'
        and column_name = 'sync_interval_seconds'
    ) as ready`);
  if (!ready?.ready) return 0;
  const floor =
    (options.customApiMinRefreshMinutes ??
      DEFAULT_CUSTOM_API_MIN_REFRESH_MINUTES) * 60;
  const targets: {
    connection_id: string;
    workspace_id: string;
    target: number;
  }[] = [];
  for (const { manifest } of registry.list()) {
    const min = manifest.minRefreshIntervalSeconds;
    targets.push(
      ...(await db.execute<{
        connection_id: string;
        workspace_id: string;
        target: number;
      }>(sql`
        select s.connection_id, s.workspace_id,
          greatest(coalesce(c.sync_interval_seconds, ${min}::integer), ${min}::integer) as target
        from connection_state s
        join connections c on c.id = s.connection_id and c.workspace_id = s.workspace_id
        where c.connector_id = ${manifest.id}
          and s.poll_interval_seconds <>
            greatest(coalesce(c.sync_interval_seconds, ${min}::integer), ${min}::integer)`)),
    );
  }
  targets.push(
    ...(await db.execute<{
      connection_id: string;
      workspace_id: string;
      target: number;
    }>(sql`
      select connection_id, workspace_id, target from (
        select s.connection_id, s.workspace_id, s.poll_interval_seconds,
          greatest(
            coalesce(
              c.sync_interval_seconds,
              greatest(
                coalesce((v.document -> 'defaults' ->> 'refreshMinutes')::integer, 60) * 60,
                ${floor}::integer
              )
            ),
            ${floor}::integer
          ) as target
        from connection_state s
        join connections c on c.id = s.connection_id and c.workspace_id = s.workspace_id
        join custom_api_definition_versions v
          on v.id = c.custom_api_definition_version_id and v.workspace_id = c.workspace_id
        where c.connector_id = ${CUSTOM_API_CONNECTOR_ID}
      ) planned
      where poll_interval_seconds <> target`)),
  );
  for (const row of targets) {
    await db.transaction((tx) =>
      setConnectionPollInterval(
        tx,
        row.workspace_id,
        row.connection_id,
        Number(row.target),
      ),
    );
  }
  return targets.length;
}
