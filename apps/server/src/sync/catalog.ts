import type { ConnectorManifest } from "@netrics/connector-sdk";
import type { ConnectorRegistry } from "@netrics/connector-runtime";
import type { Database } from "@netrics/database";
import { schema } from "@netrics/database";
import { and, eq, inArray, lt } from "drizzle-orm";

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
 * manifests. Runs in `migrate` (every deploy/upgrade) and in test setup.
 */
export async function syncCatalog(
  db: Database,
  registry: ConnectorRegistry,
): Promise<void> {
  for (const { manifest } of registry.list()) {
    await upsertConnectorCatalog(db, manifest);
    await raiseIntervalsToMinimum(db, manifest);
  }
}

/**
 * A connector whose minimum interval rose in this bundle (#962): a
 * connection's effective interval below it is raised to it, so the
 * scheduler never plans more often than the connector allows. An interval
 * chosen for the connection stays stored; its page says it no longer
 * applies. The sync engine raises it too (a custom API's instance minimum).
 */
async function raiseIntervalsToMinimum(
  db: Database,
  manifest: ConnectorManifest,
): Promise<void> {
  await db
    .update(schema.connectionState)
    .set({ pollIntervalSeconds: manifest.minRefreshIntervalSeconds })
    .where(
      and(
        lt(
          schema.connectionState.pollIntervalSeconds,
          manifest.minRefreshIntervalSeconds,
        ),
        inArray(
          schema.connectionState.connectionId,
          db
            .select({ id: schema.connections.id })
            .from(schema.connections)
            .where(eq(schema.connections.connectorId, manifest.id)),
        ),
      ),
    );
}
