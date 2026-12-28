import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  gte,
  inArray,
  lte,
  max,
  ne,
  sql,
  type SQL,
} from "drizzle-orm";

import {
  nextDueAfterIntervalChange,
  type FreshnessExpectation,
} from "@netrics/domain";

import type { PgColumn } from "drizzle-orm/pg-core";

import type { Transaction } from "./context.js";
import * as schema from "./schema.js";
import { projectFilterSql, type ProjectFilter } from "./project-filter.js";
import { deleteSignedKeyToken } from "./signed-key-tokens.js";

// Connection persistence for the API (netrics_app, inside withWorkspace).
// Every query names the workspace explicitly in addition to the RLS context
// (defense in depth): isolation must not depend on the database role being
// unprivileged.

export type ConnectionRow = typeof schema.connections.$inferSelect;
export type ConnectionStateRow = typeof schema.connectionState.$inferSelect;
export type SyncRunRow = typeof schema.syncRuns.$inferSelect;

/**
 * The OAuth account a connection is linked to (ADR 0012), without token
 * material: what the API may show.
 */
export interface ConnectionOAuthAccount {
  provider: string;
  accountEmail: string | null;
  grantedScopes: string[];
}

/**
 * The definition version and environment a custom-api connection is pinned
 * to (milestone 13), with the version's document. The document is opaque
 * here; the server validates it before use.
 */
export interface ConnectionCustomApi {
  definitionId: string;
  versionId: string;
  version: number;
  /**
   * The definition's current version (an update is offered when newer);
   * set on every pin read from the database.
   */
  currentVersion?: number;
  environmentId: string;
  document: unknown;
  datasetVersions: Record<string, number>;
}

export interface ConnectionWithState {
  row: ConnectionRow;
  state: ConnectionStateRow | null;
  /** Null for connections that are not authorized through OAuth. */
  oauth: ConnectionOAuthAccount | null;
  /** Null for bundled connectors (and connections without a pin). */
  customApi: ConnectionCustomApi | null;
}

/**
 * The pinned version's columns, for a left join on
 * custom_api_definition_versions by `customApiPinJoin`.
 */
export const customApiPinColumns = {
  definitionId: schema.customApiDefinitionVersions.definitionId,
  versionId: schema.customApiDefinitionVersions.id,
  version: schema.customApiDefinitionVersions.version,
  currentVersion: sql<number | null>`(
    select d.current_version from custom_api_definitions d
    where d.id = ${schema.customApiDefinitionVersions.definitionId}
      and d.workspace_id = ${schema.customApiDefinitionVersions.workspaceId})`.mapWith(
    Number,
  ),
  document: schema.customApiDefinitionVersions.document,
  datasetVersions: schema.customApiDefinitionVersions.datasetVersions,
};

/** Join condition of a connection's pinned version, with the workspace predicate. */
export function customApiPinJoin(workspaceId: string) {
  return and(
    eq(
      schema.customApiDefinitionVersions.id,
      schema.connections.customApiDefinitionVersionId,
    ),
    eq(schema.customApiDefinitionVersions.workspaceId, workspaceId),
  );
}

type PinColumns = {
  definitionId: string | null;
  versionId: string | null;
  version: number | null;
  currentVersion: number | null;
  document: unknown;
  datasetVersions: unknown;
} | null;

/** The pin of a joined row, or null when the connection has none. */
export function connectionCustomApi(
  environmentId: string | null,
  pin: PinColumns,
): ConnectionCustomApi | null {
  if (
    !pin ||
    environmentId === null ||
    pin.versionId === null ||
    pin.definitionId === null ||
    pin.version === null
  )
    return null;
  return {
    definitionId: pin.definitionId,
    versionId: pin.versionId,
    version: pin.version,
    currentVersion: pin.currentVersion ?? pin.version,
    environmentId,
    document: pin.document,
    datasetVersions: (pin.datasetVersions ?? {}) as Record<string, number>,
  };
}

const oauthAccountColumns = {
  provider: schema.connectionOAuth.provider,
  accountEmail: schema.connectionOAuth.accountEmail,
  grantedScopes: schema.connectionOAuth.grantedScopes,
};

/**
 * Every connection that is not a custom API builder's draft (#806). Drafts
 * are invisible to every connection path; only the draft service and the
 * places that must see every envelope (re-encryption) read them.
 */
export function notDraftConnection() {
  return ne(schema.connections.status, "draft");
}

export interface FindConnectionOptions {
  /** Also find a draft connection (the custom API draft service). */
  includeDrafts?: boolean;
}

function connectionScope(workspaceId: string, connectionId: string) {
  return and(
    eq(schema.connections.workspaceId, workspaceId),
    eq(schema.connections.id, connectionId),
  );
}

function stateScope(workspaceId: string, connectionId: string) {
  return and(
    eq(schema.connectionState.workspaceId, workspaceId),
    eq(schema.connectionState.connectionId, connectionId),
  );
}

export async function findConnection(
  tx: Transaction,
  workspaceId: string,
  connectionId: string,
  options: FindConnectionOptions = {},
): Promise<ConnectionWithState | null> {
  const [found] = await tx
    .select({ row: schema.connections, pin: customApiPinColumns })
    .from(schema.connections)
    .leftJoin(schema.customApiDefinitionVersions, customApiPinJoin(workspaceId))
    .where(
      and(
        connectionScope(workspaceId, connectionId),
        options.includeDrafts ? undefined : notDraftConnection(),
      ),
    )
    .limit(1);
  if (!found) {
    return null;
  }
  const row = found.row;
  const [state] = await tx
    .select()
    .from(schema.connectionState)
    .where(stateScope(workspaceId, connectionId))
    .limit(1);
  const [oauth] = await tx
    .select(oauthAccountColumns)
    .from(schema.connectionOAuth)
    .where(
      and(
        eq(schema.connectionOAuth.workspaceId, workspaceId),
        eq(schema.connectionOAuth.connectionId, connectionId),
      ),
    )
    .limit(1);
  return {
    row,
    state: state ?? null,
    oauth: oauth ?? null,
    customApi: connectionCustomApi(row.customApiEnvironmentId, found.pin),
  };
}

export async function listConnections(
  tx: Transaction,
  workspaceId: string,
  /** Narrows to a project (#572); absent: the full list. */
  filter: ProjectFilter = {},
): Promise<ConnectionWithState[]> {
  return selectConnections(
    tx,
    workspaceId,
    projectFilterSql(schema.connections.projectId, workspaceId, filter),
    [schema.connections.createdAt],
  );
}

/**
 * The connections pinned to a version of one custom API definition (#1161),
 * with their state, by name: what the definition's Connections tab lists.
 */
export async function listCustomApiDefinitionConnectionsWithState(
  tx: Transaction,
  workspaceId: string,
  definitionId: string,
): Promise<ConnectionWithState[]> {
  return selectConnections(
    tx,
    workspaceId,
    eq(schema.customApiDefinitionVersions.definitionId, definitionId),
    [
      asc(sql`lower(${schema.connections.name})`),
      asc(schema.connections.createdAt),
    ],
  );
}

async function selectConnections(
  tx: Transaction,
  workspaceId: string,
  where: SQL | undefined,
  orderBy: (SQL | PgColumn)[],
): Promise<ConnectionWithState[]> {
  const rows = await tx
    .select({
      row: schema.connections,
      state: schema.connectionState,
      oauth: oauthAccountColumns,
      pin: customApiPinColumns,
    })
    .from(schema.connections)
    .leftJoin(
      schema.connectionState,
      and(
        eq(schema.connectionState.connectionId, schema.connections.id),
        eq(schema.connectionState.workspaceId, workspaceId),
      ),
    )
    .leftJoin(
      schema.connectionOAuth,
      and(
        eq(schema.connectionOAuth.connectionId, schema.connections.id),
        eq(schema.connectionOAuth.workspaceId, workspaceId),
      ),
    )
    .leftJoin(schema.customApiDefinitionVersions, customApiPinJoin(workspaceId))
    .where(
      and(
        eq(schema.connections.workspaceId, workspaceId),
        notDraftConnection(),
        where,
      ),
    )
    .orderBy(...orderBy);
  return rows.map(({ pin, ...rest }) => ({
    ...rest,
    customApi: connectionCustomApi(rest.row.customApiEnvironmentId, pin),
  }));
}

/** The ids of the workspace's connections (a status board's sources). */
export async function listConnectionIds(
  tx: Transaction,
  workspaceId: string,
): Promise<string[]> {
  const rows = await tx
    .select({ id: schema.connections.id })
    .from(schema.connections)
    .where(
      and(
        eq(schema.connections.workspaceId, workspaceId),
        notDraftConnection(),
      ),
    );
  return rows.map((row) => row.id);
}

export interface NewConnection {
  id: string;
  workspaceId: string;
  connectorId: string;
  name: string;
  config: Record<string, unknown>;
  credentialsEncrypted: Buffer | null;
  projectId: string | null;
  /** Initial poll interval (the connector's minimum refresh interval). */
  pollIntervalSeconds: number;
  /**
   * The interval chosen at creation (#962), stored as the connection's own:
   * it then stays when the default changes. Absent follows the default.
   */
  syncIntervalSeconds?: number | null;
  /**
   * A connection created by an OAuth callback that still needs its config
   * (ADR 0012): not scheduled until setup is finished.
   */
  setupPending?: boolean;
  /**
   * Dataset retention chosen in setup (#492). Without it the connection
   * starts with the preset (personal data 90 days).
   */
  retention?: {
    choice: Record<string, number | null>;
    chosenBy: string | null;
  };
  /**
   * The definition version and environment a custom-api connection runs
   * (milestone 13); absent for bundled connectors.
   */
  customApi?: { definitionVersionId: string; environmentId: string };
  /**
   * A custom API builder's draft (#806): custom-api, no pin, never
   * scheduled (next_due_at stays null).
   */
  status?: "active" | "draft";
}

/**
 * Inserts the connection and its state row, due immediately (or never, while
 * setup is pending).
 */
export async function insertConnection(
  tx: Transaction,
  input: NewConnection,
): Promise<ConnectionWithState> {
  const [row] = await tx
    .insert(schema.connections)
    .values({
      id: input.id,
      workspaceId: input.workspaceId,
      connectorId: input.connectorId,
      name: input.name,
      config: input.config,
      credentialsEncrypted: input.credentialsEncrypted,
      projectId: input.projectId,
      setupPending: input.setupPending ?? false,
      status: input.status ?? "active",
      syncIntervalSeconds: input.syncIntervalSeconds ?? null,
      ...(input.customApi
        ? {
            customApiDefinitionVersionId: input.customApi.definitionVersionId,
            customApiEnvironmentId: input.customApi.environmentId,
          }
        : {}),
      ...(input.retention
        ? {
            retentionChoice: input.retention.choice,
            retentionBasis: "chosen",
            retentionChosenBy: input.retention.chosenBy,
            retentionChosenAt: new Date(),
          }
        : {}),
    })
    .returning();
  if (!row) {
    throw new Error("connection insert returned no row");
  }
  const [state] = await tx
    .insert(schema.connectionState)
    .values({
      connectionId: input.id,
      workspaceId: input.workspaceId,
      nextDueAt:
        input.setupPending || input.status === "draft" ? null : new Date(),
      pollIntervalSeconds: input.pollIntervalSeconds,
    })
    .returning();
  const [pin] = input.customApi
    ? await tx
        .select(customApiPinColumns)
        .from(schema.customApiDefinitionVersions)
        .where(
          and(
            eq(
              schema.customApiDefinitionVersions.workspaceId,
              input.workspaceId,
            ),
            eq(
              schema.customApiDefinitionVersions.id,
              input.customApi.definitionVersionId,
            ),
          ),
        )
        .limit(1)
    : [];
  return {
    row,
    state: state ?? null,
    oauth: null,
    customApi: connectionCustomApi(row.customApiEnvironmentId, pin ?? null),
  };
}

export interface ConnectionChanges {
  name?: string;
  config?: Record<string, unknown>;
  credentialsEncrypted?: Buffer | null;
  projectId?: string | null;
  /** A custom-api connection's environment (milestone 13). */
  customApiEnvironmentId?: string;
  /** The connection's own sync interval (#962); null follows the default. */
  syncIntervalSeconds?: number | null;
}

/**
 * Applies the given changes; returns null when the connection is gone.
 * New credentials (a replaced key) drop the connection's cached
 * signed-key access token in the same transaction (ADR 0020 §2).
 */
export async function updateConnection(
  tx: Transaction,
  workspaceId: string,
  connectionId: string,
  changes: ConnectionChanges,
): Promise<ConnectionRow | null> {
  const [row] = await tx
    .update(schema.connections)
    .set({ ...changes, updatedAt: new Date() })
    .where(connectionScope(workspaceId, connectionId))
    .returning();
  if (row && changes.credentialsEncrypted !== undefined) {
    await deleteSignedKeyToken(tx, workspaceId, connectionId);
  }
  return row ?? null;
}

/**
 * Ends the setup state of a connection created by an OAuth callback (ADR
 * 0012): clears setup_pending and makes the connection due now. Only the
 * caller that flips the flag gets true, so concurrent finishes schedule it
 * once. The caller queues the backfill in the same transaction.
 */
export async function finishConnectionSetup(
  tx: Transaction,
  workspaceId: string,
  connectionId: string,
): Promise<ConnectionStateRow | null> {
  const [row] = await tx
    .update(schema.connections)
    .set({ setupPending: false, updatedAt: new Date() })
    .where(
      and(
        connectionScope(workspaceId, connectionId),
        eq(schema.connections.setupPending, true),
      ),
    )
    .returning({ id: schema.connections.id });
  if (!row) {
    return null;
  }
  const [state] = await tx
    .update(schema.connectionState)
    .set({ nextDueAt: new Date() })
    .where(stateScope(workspaceId, connectionId))
    .returning();
  return state ?? null;
}

/**
 * Recovery after new credentials: the connection is healthy again, due
 * immediately, and its failure streak starts over. With `schedule: false`
 * (a connection whose setup is pending) it stays unscheduled.
 */
export async function resetConnectionAuth(
  tx: Transaction,
  workspaceId: string,
  connectionId: string,
  options: { schedule?: boolean } = {},
): Promise<ConnectionStateRow | null> {
  const [state] = await tx
    .update(schema.connectionState)
    .set({
      authState: "ok",
      authReason: null,
      consecutiveFailures: 0,
      failedSyncs: 0,
      failedSyncJobId: null,
      ...(options.schedule === false ? {} : { nextDueAt: new Date() }),
    })
    .where(stateScope(workspaceId, connectionId))
    .returning();
  return state ?? null;
}

/**
 * Sets the connection's effective sync interval (#962) and moves its next
 * sync with it (nextDueAfterIntervalChange, also kept after an active rate
 * limit's reset). The state row is the one source of truth the scheduler,
 * the sync engine and this change share: it is locked first, so a
 * scheduler tick or a finishing run is either before (and seen here) or
 * after (and plans with the new interval). Returns the state and the
 * interval it had, or null without one.
 */
export async function setConnectionPollInterval(
  tx: Transaction,
  workspaceId: string,
  connectionId: string,
  seconds: number,
  options: {
    now?: Date;
    /**
     * The connection's periodic freshness rows that count (ADR 0025),
     * read after the state row is locked, in the same transaction.
     */
    loadFreshness?: () => Promise<readonly FreshnessExpectation[]>;
  } = {},
): Promise<{ state: ConnectionStateRow; previousSeconds: number } | null> {
  const [current] = await tx
    .select()
    .from(schema.connectionState)
    .where(stateScope(workspaceId, connectionId))
    .for("update");
  if (!current) return null;
  const previousSeconds = current.pollIntervalSeconds;
  if (previousSeconds === seconds) return { state: current, previousSeconds };
  const freshness = options.loadFreshness
    ? await options.loadFreshness()
    : undefined;
  const nextDueAt = nextDueAfterIntervalChange({
    now: options.now ?? new Date(),
    nextDueAt: current.nextDueAt,
    lastSuccessAt: current.lastSuccessAt,
    oldSeconds: previousSeconds,
    newSeconds: seconds,
    rateLimitedUntil: current.rateLimitedUntil,
    ...(freshness ? { freshness } : {}),
  });
  const [state] = await tx
    .update(schema.connectionState)
    .set({ pollIntervalSeconds: seconds, nextDueAt })
    .where(stateScope(workspaceId, connectionId))
    .returning();
  return state ? { state, previousSeconds } : null;
}

/** A text[] parameter of keys, as one jsonb value (drizzle spreads arrays). */
function textArray(keys: readonly string[]) {
  return sql`array(select jsonb_array_elements_text(${JSON.stringify(keys)}::jsonb))`;
}

/**
 * Stores the datasets turned off for a connection (#964), with the
 * connection row locked (a finishing sync reads it under a share lock, so
 * it records what is off when it commits). A dataset turned off leaves
 * the backfill record (#617) and its catch-up request; one turned on again
 * gets a catch-up request: a backfill is queued for it after the next
 * incremental run, whether or not rows are stored. Returns the previous
 * list, or null without the connection.
 */
export async function setConnectionDisabledDatasets(
  tx: Transaction,
  input: {
    workspaceId: string;
    connectionId: string;
    disabled: readonly string[];
  },
): Promise<{ previous: string[] } | null> {
  const { workspaceId, connectionId } = input;
  const [current] = await tx
    .select({ disabled: schema.connections.disabledDatasets })
    .from(schema.connections)
    .where(
      and(connectionScope(workspaceId, connectionId), notDraftConnection()),
    )
    .for("update");
  if (!current) return null;
  const disabled = [...new Set(input.disabled)].sort();
  await tx
    .update(schema.connections)
    .set({ disabledDatasets: disabled, updatedAt: new Date() })
    .where(connectionScope(workspaceId, connectionId));
  const turnedOff = disabled.filter((key) => !current.disabled.includes(key));
  const turnedOn = current.disabled.filter((key) => !disabled.includes(key));
  if (turnedOff.length || turnedOn.length) {
    const off = textArray(turnedOff);
    const catchUp = schema.connectionState.datasetCatchUp;
    await tx
      .update(schema.connectionState)
      .set({
        ...(turnedOff.length
          ? {
              backfilledDatasets: sql`${schema.connectionState.backfilledDatasets} - ${off}`,
              backfillRequestedDatasets: sql`${schema.connectionState.backfillRequestedDatasets} - ${off}`,
              // A backfill running now skips them from here on: it must
              // not record them (#1023).
              backfillJobDatasets: sql`${schema.connectionState.backfillJobDatasets} - ${off}`,
            }
          : {}),
        datasetCatchUp: sql`array(
          select distinct key from unnest(${catchUp} || ${textArray(turnedOn)}) as key
          where key <> all(${off}) order by key)`,
      })
      .where(stateScope(workspaceId, connectionId));
    // The credential check asks only for the datasets synced: one that
    // failed for a dataset the account cannot read may pass with another
    // choice (#1023). The scheduler skips a connection whose check failed,
    // so the next sync is due now and checks again; failing, it stops
    // again.
    await tx
      .update(schema.connectionState)
      .set({
        authState: "ok",
        authReason: null,
        consecutiveFailures: 0,
        failedSyncs: 0,
        failedSyncJobId: null,
        nextDueAt: new Date(),
      })
      .where(
        and(
          stateScope(workspaceId, connectionId),
          eq(schema.connectionState.authState, "auth_failed"),
        ),
      );
  }
  return { previous: current.disabled };
}

/**
 * Removes the stored data of a dataset turned off on the connection
 * (#1023, remove_connection_dataset_data): its generations, records,
 * refreshes and staged reports, and the workspace's derived results. The
 * dataset stays, no longer published: turned on again, it catches up as a
 * new dataset. False when the connection is not in the workspace or the
 * dataset is not turned off. Take lockWorkspaceIngestion first, so no page
 * of it is ingested meanwhile.
 */
export async function removeConnectionDatasetData(
  tx: Transaction,
  input: { workspaceId: string; connectionId: string; key: string },
): Promise<boolean> {
  const [removed] = await tx.execute<{ removed: boolean }>(
    sql`select remove_connection_dataset_data(${input.workspaceId}::uuid, ${input.connectionId}::uuid, ${input.key}) as removed`,
  );
  return removed?.removed === true;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Whether a derived result read from `generations` (a loader's or
 * snapshot's map: dataset id or `prepared:<id>:<output>` to a generation)
 * may be cached (#1023, data_cache_admissible): every source and prepared
 * generation it read still exists, and each is held until this
 * transaction ends, so removing a dataset's data cannot miss the entry.
 * Call it in the transaction (or savepoint) that writes the entry.
 */
export async function dataCacheAdmissible(
  tx: Transaction,
  workspaceId: string,
  generations: Readonly<Record<string, string>>,
): Promise<boolean> {
  const ids = [
    ...new Set(
      Object.entries(generations)
        .filter(
          ([key, value]) =>
            (UUID.test(key) || key.startsWith("prepared:")) && UUID.test(value),
        )
        .map(([, value]) => value.toLowerCase()),
    ),
  ];
  if (ids.length === 0) return true;
  const [row] = await tx.execute<{ admissible: boolean }>(
    sql`select data_cache_admissible(${workspaceId}::uuid, ${`{${ids.join(",")}}`}::uuid[]) as admissible`,
  );
  return row?.admissible === true;
}

/**
 * Deletes the connection (state, observations and sync runs cascade). Its
 * pending jobs are cancelled first so no worker claims work for it; the app
 * role cannot delete jobs, and they stay as detached history (migration
 * 0016).
 */
export async function deleteConnection(
  tx: Transaction,
  workspaceId: string,
  connectionId: string,
): Promise<void> {
  await tx
    .update(schema.jobs)
    .set({ status: "failed", lastError: "connection deleted" })
    .where(
      and(
        eq(schema.jobs.workspaceId, workspaceId),
        eq(schema.jobs.connectionId, connectionId),
        inArray(schema.jobs.status, ["pending", "continuing"]),
      ),
    );
  await tx
    .delete(schema.connections)
    .where(connectionScope(workspaceId, connectionId));
}

/**
 * The workspace's connections with a backfill of their history queued or
 * running (the first one is queued when a connection is created, a new one
 * after a config change that refetches, #153). Screens show a widget
 * without data of such a connection as backfilling (#311).
 */
export async function findBackfillingConnectionIds(
  tx: Transaction,
  workspaceId: string,
): Promise<Set<string>> {
  const rows = await tx
    .selectDistinct({ connectionId: schema.jobs.connectionId })
    .from(schema.jobs)
    .where(
      and(
        eq(schema.jobs.workspaceId, workspaceId),
        eq(schema.jobs.kind, "connection.backfill"),
        inArray(schema.jobs.status, ["pending", "running", "continuing"]),
      ),
    );
  return new Set(
    rows.flatMap((row) => (row.connectionId ? [row.connectionId] : [])),
  );
}

/**
 * How far a connection's history is read (#378): where its last complete
 * backfill started (null without one), and whether a backfill is queued
 * or running, which may still be reading it.
 */
export async function findConnectionHistory(
  tx: Transaction,
  workspaceId: string,
  connectionId: string,
): Promise<{ historyFrom: Date | null; backfilling: boolean }> {
  const [state] = await tx
    .select({ historyFrom: schema.connectionState.historyFrom })
    .from(schema.connectionState)
    .where(
      and(
        eq(schema.connectionState.workspaceId, workspaceId),
        eq(schema.connectionState.connectionId, connectionId),
      ),
    );
  const [job] = await tx
    .select({ id: schema.jobs.id })
    .from(schema.jobs)
    .where(
      and(
        eq(schema.jobs.workspaceId, workspaceId),
        eq(schema.jobs.connectionId, connectionId),
        eq(schema.jobs.kind, "connection.backfill"),
        inArray(schema.jobs.status, ["pending", "running", "continuing"]),
      ),
    )
    .limit(1);
  return { historyFrom: state?.historyFrom ?? null, backfilling: !!job };
}

/**
 * The one currency a connection's configuration names (`currency`, as an
 * Apple Ads ad account's), or null (#378).
 */
export async function findConnectionCurrency(
  tx: Transaction,
  workspaceId: string,
  connectionId: string,
): Promise<string | null> {
  const [row] = await tx
    .select({ config: schema.connections.config })
    .from(schema.connections)
    .where(
      and(
        eq(schema.connections.workspaceId, workspaceId),
        eq(schema.connections.id, connectionId),
      ),
    );
  const currency = (row?.config as Record<string, unknown> | undefined)
    ?.currency;
  return typeof currency === "string" ? currency : null;
}

export async function listRecentSyncRuns(
  tx: Transaction,
  workspaceId: string,
  connectionId: string,
  limit: number,
): Promise<SyncRunRow[]> {
  return tx
    .select()
    .from(schema.syncRuns)
    .where(
      and(
        eq(schema.syncRuns.workspaceId, workspaceId),
        eq(schema.syncRuns.connectionId, connectionId),
      ),
    )
    .orderBy(desc(schema.syncRuns.startedAt))
    .limit(limit);
}

/** What a member sees of a run (Sync health's tiles and filter). */
export type SyncRunResult = "succeeded" | "failed" | "running";

/**
 * The one rule for a run's result, shared by the list filter and the
 * summary so a tile and its filtered table count the same runs. A
 * "continued" run succeeded. A run that met the provider's used-up
 * request limit is recorded as failed with the class rate_limited, and is
 * no failure (#781, the sync engine's rule: it resets the failure count
 * and ends an outage): it is neither failed nor makes its connection a
 * failing one.
 */
function syncRunResultSql(result: SyncRunResult) {
  const { status, errorClass } = schema.syncRuns;
  switch (result) {
    case "succeeded":
      return sql`${status} in ('succeeded', 'continued')`;
    case "failed":
      return sql`(${status} = 'failed' and ${errorClass} is distinct from 'rate_limited')`;
    case "running":
      return sql`${status} = 'running'`;
  }
}

export interface WorkspaceSyncRunFilter {
  connectionId?: string;
  /** Only runs started at or after it. */
  since?: Date;
  /** Only runs of this result; leave out for every run. */
  result?: SyncRunResult;
  limit: number;
  offset: number;
}

export type WorkspaceSyncRunRow = SyncRunRow & {
  connectionName: string;
  connectorId: string;
  /** The pin of a custom-api connection, for its connector's display name. */
  customApi: ConnectionCustomApi | null;
};

/**
 * The workspace's sync runs, newest first (started_at desc, id desc), with
 * the connection's name and connector. The workspace is named on the runs
 * and on the joined connection in addition to the RLS context.
 */
export async function listWorkspaceSyncRuns(
  tx: Transaction,
  workspaceId: string,
  filter: WorkspaceSyncRunFilter,
): Promise<{ rows: WorkspaceSyncRunRow[]; total: number }> {
  const where = and(
    eq(schema.syncRuns.workspaceId, workspaceId),
    // Like the connection list and detail: a builder's draft is not shown.
    notDraftConnection(),
    filter.connectionId
      ? eq(schema.syncRuns.connectionId, filter.connectionId)
      : undefined,
    filter.result ? syncRunResultSql(filter.result) : undefined,
    filter.since ? gte(schema.syncRuns.startedAt, filter.since) : undefined,
  );
  const joined = and(
    eq(schema.connections.id, schema.syncRuns.connectionId),
    eq(schema.connections.workspaceId, schema.syncRuns.workspaceId),
  );
  const [totalRow] = await tx
    .select({ total: count() })
    .from(schema.syncRuns)
    .innerJoin(schema.connections, joined)
    .where(where);
  const found = await tx
    .select({
      run: schema.syncRuns,
      connectionName: schema.connections.name,
      connectorId: schema.connections.connectorId,
      environmentId: schema.connections.customApiEnvironmentId,
      pin: customApiPinColumns,
    })
    .from(schema.syncRuns)
    .innerJoin(schema.connections, joined)
    .leftJoin(schema.customApiDefinitionVersions, customApiPinJoin(workspaceId))
    .where(where)
    .orderBy(desc(schema.syncRuns.startedAt), desc(schema.syncRuns.id))
    .limit(filter.limit)
    .offset(filter.offset);
  return {
    rows: found.map((f) => ({
      ...f.run,
      connectionName: f.connectionName,
      connectorId: f.connectorId,
      customApi: connectionCustomApi(f.environmentId, f.pin),
    })),
    total: totalRow?.total ?? 0,
  };
}

export interface SyncRunSummaryCounts {
  runs: number;
  succeeded: number;
  failed: number;
  running: number;
  /**
   * Connections with at least one failed run since the given time, by
   * the same rule as `failed` (a rate limit is no failure).
   */
  failingConnections: number;
}

/**
 * Counts of the workspace's runs started at or after `since`; of one
 * connection's with `connectionId`.
 */
export async function summarizeSyncRuns(
  tx: Transaction,
  workspaceId: string,
  since: Date,
  options: { connectionId?: string } = {},
): Promise<SyncRunSummaryCounts> {
  const counted = (result: SyncRunResult) =>
    sql<number>`count(*) filter (where ${syncRunResultSql(result)})`.mapWith(
      Number,
    );
  const [row] = await tx
    .select({
      runs: count(),
      succeeded: counted("succeeded"),
      failed: counted("failed"),
      running: counted("running"),
      failingConnections: countDistinct(
        sql`case when ${syncRunResultSql("failed")} then ${schema.syncRuns.connectionId} end`,
      ),
    })
    .from(schema.syncRuns)
    .innerJoin(
      schema.connections,
      and(
        eq(schema.connections.id, schema.syncRuns.connectionId),
        eq(schema.connections.workspaceId, schema.syncRuns.workspaceId),
      ),
    )
    .where(
      and(
        eq(schema.syncRuns.workspaceId, workspaceId),
        notDraftConnection(),
        gte(schema.syncRuns.startedAt, since),
        options.connectionId
          ? eq(schema.syncRuns.connectionId, options.connectionId)
          : undefined,
      ),
    );
  return {
    runs: row?.runs ?? 0,
    succeeded: row?.succeeded ?? 0,
    failed: row?.failed ?? 0,
    running: row?.running ?? 0,
    failingConnections: row?.failingConnections ?? 0,
  };
}

export interface ObservationFilter {
  metricKey?: string;
  from?: Date;
  to?: Date;
  limit: number;
  /** Leave out observations whose value is 0 (#623). */
  nonZero?: boolean;
}

export interface ObservationRow {
  metricKey: string;
  seriesKey: string;
  sourceTimestamp: Date;
  value: number;
  dimensions: unknown;
  ingestedAt: Date;
}

/** Newest first, then by metric and series; joined with the metric key. */
export async function listObservations(
  tx: Transaction,
  workspaceId: string,
  connectionId: string,
  filter: ObservationFilter,
): Promise<ObservationRow[]> {
  return (
    tx
      .select({
        metricKey: schema.metricDefinitions.key,
        seriesKey: schema.observations.seriesKey,
        sourceTimestamp: schema.observations.sourceTimestamp,
        value: schema.observations.value,
        dimensions: schema.observations.dimensions,
        ingestedAt: schema.observations.ingestedAt,
      })
      .from(schema.observations)
      .innerJoin(
        schema.metricDefinitions,
        eq(schema.observations.metricDefinitionId, schema.metricDefinitions.id),
      )
      .where(
        and(
          eq(schema.observations.workspaceId, workspaceId),
          eq(schema.observations.connectionId, connectionId),
          filter.metricKey
            ? eq(schema.metricDefinitions.key, filter.metricKey)
            : undefined,
          filter.from
            ? gte(schema.observations.sourceTimestamp, filter.from)
            : undefined,
          filter.to
            ? lte(schema.observations.sourceTimestamp, filter.to)
            : undefined,
          filter.nonZero ? ne(schema.observations.value, 0) : undefined,
        ),
      )
      // Rows of the same time (one per series) come in one fixed order;
      // without the tie-break they followed where the rows lay in the table.
      .orderBy(
        desc(schema.observations.sourceTimestamp),
        asc(schema.metricDefinitions.key),
        asc(schema.observations.metricDefinitionId),
        asc(schema.observations.seriesKey),
      )
      .limit(filter.limit)
  );
}

/**
 * The newest observation day per `resource` dimension of the given metrics
 * of one connection (e.g. which App Store apps have analytics data, #174).
 */
export async function latestObservationByResource(
  tx: Transaction,
  workspaceId: string,
  connectionId: string,
  metricKeys: readonly string[],
): Promise<Map<string, Date>> {
  if (metricKeys.length === 0) {
    return new Map();
  }
  const resource = sql<
    string | null
  >`${schema.observations.dimensions} ->> 'resource'`;
  const rows = await tx
    .select({
      resource,
      latest: max(schema.observations.sourceTimestamp),
    })
    .from(schema.observations)
    .innerJoin(
      schema.metricDefinitions,
      eq(schema.observations.metricDefinitionId, schema.metricDefinitions.id),
    )
    .where(
      and(
        eq(schema.observations.workspaceId, workspaceId),
        eq(schema.observations.connectionId, connectionId),
        inArray(schema.metricDefinitions.key, [...metricKeys]),
      ),
    )
    .groupBy(resource);
  return new Map(
    rows.flatMap((row) =>
      row.resource && row.latest ? [[row.resource, row.latest] as const] : [],
    ),
  );
}
