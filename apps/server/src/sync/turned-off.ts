import { and, eq, sql } from "drizzle-orm";
import {
  datasetSelection,
  type ConnectorManifest,
} from "@netrics/connector-sdk";
import {
  lockWorkspaceIngestion,
  resolveDataPolicy,
  schema,
  setIngestTimeout,
  type Transaction,
} from "@netrics/database";
import type { DataPolicy } from "@netrics/domain";

/**
 * The connection's datasets turned off now, read under the workspace
 * ingestion lock (440) and the connection row's share lock (#1023): what
 * a run may still write is decided at the write, not at the run's start.
 * Removing a dataset's stored data takes the same lock and then the row,
 * so a page, an empty receipt or a stage of a dataset turned off (and
 * perhaps emptied) since the run started is never stored after it. Both
 * waits are bounded by the ingest timeout, as an ingested page's are.
 */
export async function datasetsTurnedOffNow(
  tx: Transaction,
  scope: {
    workspaceId: string;
    connectionId: string;
    policyDefaults?: DataPolicy | undefined;
  },
  manifest: Pick<ConnectorManifest, "datasets" | "optionalDatasets">,
): Promise<ReadonlySet<string>> {
  const { policy } = await resolveDataPolicy(
    tx,
    scope.workspaceId,
    scope.policyDefaults,
  );
  const previous = await setIngestTimeout(tx, policy, { keepStricter: true });
  await lockWorkspaceIngestion(tx, scope.workspaceId);
  const [row] = await tx
    .select({ disabled: schema.connections.disabledDatasets })
    .from(schema.connections)
    .where(
      and(
        eq(schema.connections.workspaceId, scope.workspaceId),
        eq(schema.connections.id, scope.connectionId),
      ),
    )
    .for("share");
  await tx.execute(
    sql`select set_config('statement_timeout', ${previous}, true)`,
  );
  return new Set(row ? datasetSelection(manifest, row.disabled).off : []);
}
