import { rethrowWorkspaceGone } from "./context.js";
import { createHash, randomUUID } from "node:crypto";
import { and, asc, desc, eq, gt, sql, isNull, or } from "drizzle-orm";
import {
  DATASET_LIMITS,
  datasetRecordKey,
  datasetTimeKey,
  datasetPartitionMatches,
  datasetRetentionDays,
  sourceDatasetSchema,
  validateDatasetPage,
  type DatasetPage,
  type SourceDatasetDefinition,
} from "@netrics/contracts";
import { hasSqlstate, type Db, type Transaction } from "./context.js";
import { SERIALIZATION_RETRY_SQLSTATES } from "./serialization-retry.js";
import {
  datasetGenerationRowLimit,
  exceedsDataPolicy,
  type DataPolicy,
} from "@netrics/domain";
import { datasetWorkspaceBytes } from "./data-usage.js";
import { resolveDataPolicy } from "./data-policy.js";
import { connectionDatasetRetentionDays } from "./connection-retention.js";
import {
  connections,
  dataDatasets,
  dataSchemaVersions,
  dataRefreshes,
  dataPages,
  dataGenerations,
  dataRecords,
} from "./schema.js";

export class DatasetStoreError extends Error {
  constructor(
    public readonly code: string,
    options?: { cause?: Error },
  ) {
    super(code, options);
    this.name = "DatasetStoreError";
  }
}

/**
 * Only the SQLSTATE of a redacted driver error: no message, SQL or
 * parameters. It lets a caller's retry see a serialization failure or
 * deadlock behind dataset_storage_failed (#598); before, such a conflict
 * was retried nowhere and answered as a storage failure.
 */
class RedactedSqlstate extends Error {
  constructor(public readonly code: string) {
    super("SQLSTATE " + code);
    this.name = "RedactedSqlstate";
  }
}
const fail = (code: string): never => {
  throw new DatasetStoreError(code);
};
const DAY = 86_400_000;
function earlier(a: Date | null, b: Date | null): Date | null {
  if (a === null) return b;
  if (b === null) return a;
  return a < b ? a : b;
}
function retentionExpiry(collectedAt: Date, days: number | null): Date | null {
  if (days === null) return null;
  const millis = collectedAt.getTime() + days * DAY;
  // Beyond the database/client timestamp range means no practical expiry.
  return millis <= 253402300799000 ? new Date(millis) : null;
}
/** Canonical structural digest; never expose raw records through errors. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (value !== null && typeof value === "object")
    return (
      "{" +
      Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, item]) => JSON.stringify(key) + ":" + stable(item))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}
function compatible(
  before: SourceDatasetDefinition,
  after: SourceDatasetDefinition,
): boolean {
  if (
    before.retentionDays !== after.retentionDays ||
    before.fields.some((old) => {
      const next = after.fields.find((f) => f.id === old.id);
      return (
        next &&
        (old.classification !== next.classification ||
          old.retentionDays !== next.retentionDays)
      );
    })
  )
    return false;
  if (after.mode === "snapshot") return true;
  if (
    stable(before.keyFields) !== stable(after.keyFields) ||
    before.mode !== after.mode ||
    before.reportingField !== after.reportingField ||
    before.reportingTimeZone !== after.reportingTimeZone
  )
    return false;
  const next = new Map(after.fields.map((f) => [f.id, f]));
  if (
    !before.fields.every((field) => {
      const f = next.get(field.id);
      return (
        f &&
        f.type === field.type &&
        f.unit === field.unit &&
        f.scale === field.scale &&
        f.currencyField === field.currencyField &&
        (f.nullable || !field.nullable)
      );
    })
  )
    return false;
  return after.fields.every(
    (field) => before.fields.some((f) => f.id === field.id) || field.nullable,
  );
}

/** Register under the tenant transaction; serialize ingestion for this dataset. */
async function register(
  tx: Transaction,
  workspaceId: string,
  connectionId: string | null,
  definition: SourceDatasetDefinition,
  kind: "source" | "manual",
  maxSources: number | null,
) {
  if (kind === "source") {
    if (!connectionId) return fail("dataset_connection_not_found");
    const [connection] = await tx
      .select({ id: connections.id })
      .from(connections)
      .where(
        and(
          eq(connections.id, connectionId),
          eq(connections.workspaceId, workspaceId),
        ),
      );
    if (!connection) return fail("dataset_connection_not_found");
  } else if (connectionId !== null)
    return fail("dataset_manual_connection_invalid");
  const created = await tx
    .insert(dataDatasets)
    .values({
      workspaceId,
      connectionId,
      key: definition.key,
      name: definition.name,
      kind,
    })
    .onConflictDoNothing()
    .returning({ id: dataDatasets.id });
  if (created.length && maxSources !== null) {
    const [count] = await tx
      .select({ count: sql<string>`count(*)` })
      .from(dataDatasets)
      .where(eq(dataDatasets.workspaceId, workspaceId));
    if (exceedsDataPolicy(Number(count?.count ?? 0), maxSources))
      fail("dataset_source_quota");
  }
  const [dataset] = await tx
    .select()
    .from(dataDatasets)
    .where(
      and(
        eq(dataDatasets.workspaceId, workspaceId),
        eq(dataDatasets.kind, kind),
        connectionId === null
          ? isNull(dataDatasets.connectionId)
          : eq(dataDatasets.connectionId, connectionId),
        eq(dataDatasets.key, definition.key),
      ),
    )
    .for("update");
  if (!dataset) return fail("dataset_not_found");
  const [latest] = await tx
    .select()
    .from(dataSchemaVersions)
    .where(
      and(
        eq(dataSchemaVersions.workspaceId, workspaceId),
        eq(dataSchemaVersions.datasetId, dataset.id),
      ),
    )
    .orderBy(desc(dataSchemaVersions.version))
    .limit(1);
  const [existing] = await tx
    .select()
    .from(dataSchemaVersions)
    .where(
      and(
        eq(dataSchemaVersions.workspaceId, workspaceId),
        eq(dataSchemaVersions.datasetId, dataset.id),
        eq(dataSchemaVersions.version, definition.version),
      ),
    );
  // As read (#1024: a money unit filled in), so a definition stored in an
  // older shape is the same version as the one a connector declares now.
  const stored = existing && sourceDatasetSchema.safeParse(existing.definition);
  if (
    existing &&
    stable(stored?.success ? stored.data : existing.definition) !==
      stable(definition)
  )
    fail("dataset_schema_version_conflict");
  if (!existing) {
    if (
      latest &&
      (definition.version <= latest.version ||
        !compatible(sourceDatasetSchema.parse(latest.definition), definition))
    )
      fail("dataset_schema_incompatible");
    await tx.insert(dataSchemaVersions).values({
      workspaceId,
      datasetId: dataset.id,
      version: definition.version,
      definition,
    });
  }
  return dataset;
}

/** Host-owned schema registration for templates; never invents records or a refresh. */
export async function registerSourceDataset(
  tx: Transaction,
  input: {
    workspaceId: string;
    connectionId: string;
    definition: SourceDatasetDefinition;
    policyDefaults?: DataPolicy;
  },
) {
  const definition = sourceDatasetSchema.parse(input.definition);
  const { policy } = await resolveDataPolicy(
    tx,
    input.workspaceId,
    input.policyDefaults,
  );
  return register(
    tx,
    input.workspaceId,
    input.connectionId,
    definition,
    "source",
    policy.maxSources,
  );
}

export interface IngestDatasetPageInput {
  workspaceId: string;
  connectionId: string | null;
  kind?: "source" | "manual";
  definition: SourceDatasetDefinition;
  page: DatasetPage;
  now?: Date;
  /** Host clock for admission after database lock waits. */
  clock?: () => Date;
  /** Host-only replay provenance; never extend a retained source deadline. */
  retainedSource?: { collectedAt: Date; expiresAt: Date | null };
  /** Instance defaults; workspace/tier overrides resolve in the tenant transaction. */
  policyDefaults?: DataPolicy;
  /** Compatibility shorthand for an explicit storage quota. */
  maxWorkspaceBytes?: number | null;
}

/** Page + checkpoint callers share one transaction. No generation until complete. */
async function ingestPage(
  tx: Transaction,
  input: IngestDatasetPageInput,
  scope: { previousTimeout?: string },
): Promise<{
  datasetId: string;
  generationId: string | null;
  replayed: boolean;
}> {
  const { policy } = await resolveDataPolicy(
    tx,
    input.workspaceId,
    input.policyDefaults,
  );
  const quota =
    input.maxWorkspaceBytes === undefined
      ? policy.maxWorkspaceBytes
      : input.maxWorkspaceBytes;
  if (quota !== null && (!Number.isSafeInteger(quota) || quota < 1))
    return fail("dataset_quota_invalid");
  const generationRows = datasetGenerationRowLimit(policy);
  const definitionResult = sourceDatasetSchema.safeParse(input.definition);
  if (!definitionResult.success) return fail("dataset_schema_invalid");
  const definition = definitionResult.data;
  let page: DatasetPage;
  try {
    page = validateDatasetPage(definition, input.page);
  } catch (caught) {
    rethrowWorkspaceGone(caught);
    return fail("dataset_page_invalid");
  }
  const { workspaceId, connectionId } = input;
  // Scoped to this page: ingestDatasetPage restores the caller's value.
  scope.previousTimeout = await setIngestTimeout(tx, policy);
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${workspaceId}::uuid::text, 440))`,
  );
  // Retention inputs are read under the lock, which policy and connection
  // retention changes take too: a change made while this page waited applies.
  const { policy: lockedPolicy } = await resolveDataPolicy(
    tx,
    input.workspaceId,
    input.policyDefaults,
  );
  const now = input.clock?.() ?? input.now ?? new Date();
  // The connection's choice (#492) replaces the connector's declaration.
  const requestedRetention =
    connectionId !== null && (input.kind ?? "source") === "source"
      ? await connectionDatasetRetentionDays(
          tx,
          workspaceId,
          connectionId,
          definition,
        )
      : datasetRetentionDays(definition);
  const retentionDays =
    lockedPolicy.maxRetentionDays === null
      ? requestedRetention
      : Math.min(requestedRetention ?? Infinity, lockedPolicy.maxRetentionDays);
  const sourceCollectedAt = input.retainedSource?.collectedAt ?? now;
  const expiresAt = earlier(
    retentionExpiry(sourceCollectedAt, retentionDays),
    input.retainedSource?.expiresAt ?? null,
  );
  if ((expiresAt !== null && expiresAt <= now) || sourceCollectedAt > now)
    return fail("dataset_replay_unavailable");
  const dataset = await register(
    tx,
    workspaceId,
    connectionId,
    definition,
    input.kind ?? "source",
    policy.maxSources,
  );
  await tx
    .insert(dataRefreshes)
    .values({
      workspaceId,
      datasetId: dataset.id,
      schemaVersion: definition.version,
      refreshKey: page.refreshKey,
      replacementWindow: page.window ?? null,
      sourceCollectedAt,
      expiresAt,
      createdAt: now,
    })
    .onConflictDoNothing();
  const [refresh] = await tx
    .select()
    .from(dataRefreshes)
    .where(
      and(
        eq(dataRefreshes.workspaceId, workspaceId),
        eq(dataRefreshes.datasetId, dataset.id),
        eq(dataRefreshes.refreshKey, page.refreshKey),
      ),
    )
    .for("update");
  if (!refresh) return fail("dataset_refresh_not_found");
  // Later unstaged pages must not outlive the first page's retained deadline.
  // Recheck after waits/writes, including an idempotent replay's read path.
  const admissionExpiry = earlier(expiresAt, refresh.expiresAt);
  const assertFreshRefresh = () => {
    if (admissionExpiry !== null && admissionExpiry <= (input.clock?.() ?? now))
      fail("dataset_refresh_expired");
  };
  assertFreshRefresh();
  if (
    refresh.schemaVersion !== definition.version ||
    stable(refresh.replacementWindow) !== stable(page.window ?? null)
  )
    fail("dataset_refresh_conflict");
  const digest = createHash("sha256").update(stable(page)).digest("hex");
  const [existing] = await tx
    .select()
    .from(dataPages)
    .where(
      and(
        eq(dataPages.workspaceId, workspaceId),
        eq(dataPages.refreshId, refresh.id),
        eq(dataPages.pageKey, page.pageKey),
      ),
    );
  if (existing) {
    if (existing.digest !== digest) fail("dataset_page_conflict");
    const [generation] = await tx
      .select({ id: dataGenerations.id })
      .from(dataGenerations)
      .where(
        and(
          eq(dataGenerations.workspaceId, workspaceId),
          eq(dataGenerations.datasetId, dataset.id),
          eq(dataGenerations.refreshKey, page.refreshKey),
        ),
      );
    assertFreshRefresh();
    return {
      datasetId: dataset.id,
      generationId: generation?.id ?? null,
      replayed: true,
    };
  }
  if (refresh.complete) fail("dataset_refresh_already_complete");
  if (refresh.lastPageKey !== page.previousPageKey)
    fail("dataset_page_out_of_order");
  if (
    exceedsDataPolicy(refresh.pageCount + 1, policy.maxRefreshPages) ||
    exceedsDataPolicy(refresh.rowCount + page.records.length, generationRows)
  )
    fail("dataset_refresh_limit");
  await tx.insert(dataPages).values({
    workspaceId,
    refreshId: refresh.id,
    pageKey: page.pageKey,
    sequence: refresh.pageCount + 1,
    digest,
    payload: page,
  });
  await tx
    .update(dataRefreshes)
    .set({
      lastPageKey: page.pageKey,
      pageCount: refresh.pageCount + 1,
      rowCount: refresh.rowCount + page.records.length,
      complete: page.complete,
    })
    .where(
      and(
        eq(dataRefreshes.id, refresh.id),
        eq(dataRefreshes.workspaceId, workspaceId),
      ),
    );
  if (!page.complete) {
    if (
      quota !== null &&
      exceedsDataPolicy(
        await datasetWorkspaceBytes(tx, workspaceId, now),
        quota,
      )
    )
      fail("dataset_workspace_quota");
    assertFreshRefresh();
    return { datasetId: dataset.id, generationId: null, replayed: false };
  }

  const [previous] = await tx
    .select()
    .from(dataGenerations)
    .where(
      and(
        eq(dataGenerations.workspaceId, workspaceId),
        eq(dataGenerations.datasetId, dataset.id),
      ),
    )
    .orderBy(desc(dataGenerations.sequence))
    .limit(1);
  if (
    previous &&
    (previous.sourceStartedAt > refresh.createdAt ||
      previous.schemaVersion > definition.version)
  )
    fail("dataset_refresh_superseded");
  type Row = {
    values: Record<string, unknown>;
    collectedAt: Date;
    expiresAt: Date | null;
  };
  const rows = new Map<string, Row>();
  if (previous && definition.mode !== "snapshot") {
    const oldQuery = tx
      .select()
      .from(dataRecords)
      .where(
        and(
          eq(dataRecords.workspaceId, workspaceId),
          eq(dataRecords.generationId, previous.id),
          or(isNull(dataRecords.expiresAt), gt(dataRecords.expiresAt, now)),
        ),
      );
    const old = await (generationRows === null
      ? oldQuery
      : oldQuery.limit(generationRows + 1));
    if (exceedsDataPolicy(old.length, generationRows))
      fail("dataset_generation_limit");
    for (const row of old) {
      const values = { ...(row.values as Record<string, unknown>) };
      for (const field of definition.fields)
        if (!Object.hasOwn(values, field.id) && field.nullable)
          values[field.id] = null;
      const expiry = earlier(
        row.expiresAt,
        retentionExpiry(row.collectedAt, retentionDays),
      );
      if (expiry !== null && expiry <= now) continue;
      if (page.window) {
        const time = values[definition.reportingField!] as string;
        const instant =
          definition.fields.find(
            (field) => field.id === definition.reportingField,
          )?.type === "timestamp";
        if (
          (instant
            ? datasetTimeKey(time) >= datasetTimeKey(page.window.from)
            : time >= page.window.from) &&
          (instant
            ? datasetTimeKey(time) < datasetTimeKey(page.window.toExclusive)
            : time < page.window.toExclusive) &&
          datasetPartitionMatches(definition, values, page.window.partition)
        )
          continue;
      }
      rows.set(row.recordKey, {
        values,
        collectedAt: row.collectedAt,
        expiresAt: expiry,
      });
    }
  }
  const pagesQuery = tx
    .select()
    .from(dataPages)
    .where(
      and(
        eq(dataPages.workspaceId, workspaceId),
        eq(dataPages.refreshId, refresh.id),
      ),
    )
    .orderBy(asc(dataPages.sequence));
  const pages = await (policy.maxRefreshPages === null
    ? pagesQuery
    : pagesQuery.limit(policy.maxRefreshPages));
  if (
    pages.length !== refresh.pageCount + 1 ||
    pages.some((entry, index) => entry.sequence !== index + 1)
  )
    fail("dataset_refresh_incomplete");
  const seen = new Map<string, string>();
  for (const staged of pages) {
    const payload = staged.payload as DatasetPage;
    for (const record of payload.records) {
      const key = datasetRecordKey(definition, record.values);
      const signature = stable(record);
      if (seen.has(key) && seen.get(key) !== signature)
        fail("dataset_record_identity_conflict");
      seen.set(key, signature);
      if (record.deleted) {
        rows.delete(key);
        continue;
      }
      const old = rows.get(key);
      if (
        definition.mode === "append" &&
        old &&
        stable(old.values) !== stable(record.values)
      )
        fail("dataset_append_identity_conflict");
      if (definition.mode === "append" && old) continue;
      rows.set(key, {
        values: record.values,
        collectedAt: refresh.sourceCollectedAt,
        expiresAt: refresh.expiresAt,
      });
    }
  }
  if (exceedsDataPolicy(rows.size, generationRows))
    fail("dataset_generation_limit");
  let bytes = 0;
  let generationExpiresAt = expiresAt;
  for (const row of rows.values()) {
    bytes += Buffer.byteLength(JSON.stringify(row.values));
    if (
      row.expiresAt === null ||
      (generationExpiresAt !== null && row.expiresAt > generationExpiresAt)
    )
      generationExpiresAt = row.expiresAt;
  }
  if (exceedsDataPolicy(bytes, policy.maxGenerationBytes))
    fail("dataset_generation_limit");
  const [generation] = await tx
    .insert(dataGenerations)
    .values({
      workspaceId,
      datasetId: dataset.id,
      schemaVersion: definition.version,
      refreshKey: page.refreshKey,
      sequence: (previous?.sequence ?? 0) + 1,
      rowCount: rows.size,
      expiresAt: generationExpiresAt,
      createdAt: now,
      sourceStartedAt: refresh.createdAt,
    })
    .returning();
  if (!generation) return fail("dataset_generation_not_created");
  const entries = [...rows].map(([recordKey, row]) => ({
    generationId: generation.id,
    workspaceId,
    recordKey,
    ...row,
  }));
  for (let offset = 0; offset < entries.length; offset += 1000)
    await tx.insert(dataRecords).values(entries.slice(offset, offset + 1000));
  if (
    quota !== null &&
    exceedsDataPolicy(await datasetWorkspaceBytes(tx, workspaceId, now), quota)
  )
    fail("dataset_workspace_quota");
  await tx
    .update(dataDatasets)
    .set({ hasPublishedData: true })
    .where(
      and(
        eq(dataDatasets.workspaceId, workspaceId),
        eq(dataDatasets.id, dataset.id),
      ),
    );
  assertFreshRefresh();
  return {
    datasetId: dataset.id,
    generationId: generation.id,
    replayed: false,
  };
}

/** Bounded authorized preview. A requested generation never falls back to latest. */
export async function previewDataset(
  tx: Transaction,
  input: {
    workspaceId: string;
    datasetId: string;
    generationId?: string;
    limit?: number;
    now?: Date;
  },
) {
  const limit = input.limit ?? DATASET_LIMITS.previewRows;
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > DATASET_LIMITS.previewRows
  )
    return fail("dataset_preview_limit");
  const now = input.now ?? new Date();
  const [generation] = await tx
    .select()
    .from(dataGenerations)
    .where(
      and(
        eq(dataGenerations.workspaceId, input.workspaceId),
        eq(dataGenerations.datasetId, input.datasetId),
        ...(input.generationId
          ? [eq(dataGenerations.id, input.generationId)]
          : []),
      ),
    )
    .orderBy(desc(dataGenerations.sequence))
    .limit(1);
  if (
    !generation ||
    (generation.expiresAt !== null && generation.expiresAt <= now)
  )
    return null;
  const rows = await tx
    .select({ values: dataRecords.values })
    .from(dataRecords)
    .where(
      and(
        eq(dataRecords.workspaceId, input.workspaceId),
        eq(dataRecords.generationId, generation.id),
        or(isNull(dataRecords.expiresAt), gt(dataRecords.expiresAt, now)),
      ),
    )
    .orderBy(asc(dataRecords.recordKey))
    .limit(limit);
  return {
    generation,
    rows: rows.map((row) => row.values as Record<string, unknown>),
  };
}

/**
 * Per-statement ingest bound when the query policy sets none (`null`).
 * Ingestion still needs a bound so a stuck statement cannot hold the
 * workspace ingest lock indefinitely.
 */
export const DATASET_INGEST_TIMEOUT_MS = 300_000;

/** PostgreSQL's upper limit for `statement_timeout`, in milliseconds. */
export const MAX_STATEMENT_TIMEOUT_MS = 2_147_483_647;

/**
 * Sets the ingest bound (the policy's queryTimeoutMs, else
 * DATASET_INGEST_TIMEOUT_MS, clamped to PostgreSQL's range) as this
 * transaction's statement timeout, and returns the previous value for the
 * caller to restore. Taken before the workspace ingestion lock, so waiting
 * for that lock is bounded too.
 *
 * With `keepStricter`, a nonzero statement timeout that is already tighter
 * (for example a role-level setting) stays in place, so bounding a lock
 * wait never makes it longer than before.
 */
export async function setIngestTimeout(
  tx: Transaction,
  policy: Pick<DataPolicy, "queryTimeoutMs">,
  options: { keepStricter?: boolean } = {},
): Promise<string> {
  const bound = Math.min(
    policy.queryTimeoutMs ?? DATASET_INGEST_TIMEOUT_MS,
    MAX_STATEMENT_TIMEOUT_MS,
  );
  const [timeout] = options.keepStricter
    ? await tx.execute<{ previous: string }>(
        sql`select current.previous, set_config('statement_timeout', (case when current.ms > 0 and current.ms < ${bound} then current.ms else ${bound} end)::bigint::text, true)
            from (select current_setting('statement_timeout') as previous,
                         floor(extract(epoch from current_setting('statement_timeout')::interval) * 1000) as ms) as current`,
      )
    : await tx.execute<{ previous: string }>(
        sql`select current_setting('statement_timeout') as previous, set_config('statement_timeout', ${String(bound)}, true)`,
      );
  return timeout?.previous ?? "0";
}

/** Hide driver SQL/parameters from worker logs and API error paths. */
export async function ingestDatasetPage(
  tx: Transaction,
  input: IngestDatasetPageInput,
) {
  // The ingest timeout must not leak into the rest of the caller's
  // transaction (checkpoint, audit and later sync work).
  const scope: { previousTimeout?: string } = {};
  let failed = false;
  try {
    return await ingestPage(tx, input, scope);
  } catch (error) {
    rethrowWorkspaceGone(error);
    failed = true;
    if (error instanceof DatasetStoreError) throw error;
    const sqlstate = SERIALIZATION_RETRY_SQLSTATES.find((code) =>
      hasSqlstate(error, code),
    );
    throw new DatasetStoreError(
      "dataset_storage_failed",
      sqlstate ? { cause: new RedactedSqlstate(sqlstate) } : undefined,
    );
  } finally {
    if (scope.previousTimeout !== undefined) {
      const reset = tx.execute(
        sql`select set_config('statement_timeout', ${scope.previousTimeout}, true)`,
      );
      // After a database error the transaction (or the caller's savepoint) is
      // aborted and rolling it back resets the setting; keep the original error.
      if (failed) await reset.catch(() => undefined);
      else await reset;
    }
  }
}

/**
 * A source dataset its connector checked completely without rows (SDK 0.2.12
 * `receivedDatasets`, #666): stores an empty generation, so the dataset reads
 * as received and empty instead of pending, with this check as its refresh
 * time. It never replaces stored rows: nothing happens while the latest
 * generation holds rows, or when history was published and is gone (that
 * stays `data_source_history_unavailable`).
 */
export async function receiveEmptySourceDataset(
  tx: Transaction,
  input: Omit<IngestDatasetPageInput, "page" | "kind" | "retainedSource"> & {
    connectionId: string;
  },
): Promise<{ datasetId: string; generationId: string } | null> {
  const parsed = sourceDatasetSchema.safeParse(input.definition);
  if (!parsed.success) return fail("dataset_schema_invalid");
  const definition = parsed.data;
  const { workspaceId, connectionId } = input;
  // The ingestion lock, before reading what is stored: a concurrent page of
  // this dataset commits either wholly before or after this check.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${workspaceId}::uuid::text, 440))`,
  );
  const [dataset] = await tx
    .select({ id: dataDatasets.id, published: dataDatasets.hasPublishedData })
    .from(dataDatasets)
    .where(
      and(
        eq(dataDatasets.workspaceId, workspaceId),
        eq(dataDatasets.connectionId, connectionId),
        eq(dataDatasets.key, definition.key),
        eq(dataDatasets.kind, "source"),
      ),
    );
  if (dataset) {
    const [latest] = await tx
      .select({ rowCount: dataGenerations.rowCount })
      .from(dataGenerations)
      .where(
        and(
          eq(dataGenerations.workspaceId, workspaceId),
          eq(dataGenerations.datasetId, dataset.id),
        ),
      )
      .orderBy(desc(dataGenerations.sequence))
      .limit(1);
    if (latest ? latest.rowCount > 0 : dataset.published) return null;
  }
  // A replacement window must be given; with no rows stored, the widest one
  // replaces nothing.
  const instant =
    definition.fields.find((field) => field.id === definition.reportingField)
      ?.type === "timestamp";
  const result = await ingestDatasetPage(tx, {
    ...input,
    kind: "source",
    page: {
      datasetKey: definition.key,
      schemaVersion: definition.version,
      refreshKey: `received:${randomUUID()}`,
      pageKey: "0",
      previousPageKey: null,
      complete: true,
      records: [],
      ...(definition.mode === "replace_window"
        ? {
            window: instant
              ? {
                  from: "1970-01-01T00:00:00.000Z",
                  toExclusive: "9999-12-31T00:00:00.000Z",
                  partition: {},
                }
              : {
                  from: "1970-01-01",
                  toExclusive: "9999-12-31",
                  partition: {},
                },
          }
        : {}),
    },
  });
  return result.generationId
    ? { datasetId: result.datasetId, generationId: result.generationId }
    : null;
}

/**
 * Scheduler-only bounded maintenance; no raw records are returned to its role.
 * One call prunes at most `batch` rows per step and never waits for a row
 * lock (#517): rows a concurrent transaction holds are left for a later
 * call. `more` is true while a step filled its batch or rows it would prune
 * remain, so a short batch alone does not mean the history is drained.
 */
export async function pruneDatasetHistoryBatch(
  db: Db | Transaction,
  now = new Date(),
  batch = 10_000,
): Promise<{ deleted: number; more: boolean }> {
  if (!Number.isInteger(batch) || batch < 1 || batch > 10_000)
    return fail("dataset_prune_limit");
  const [row] = await db.execute<{ deleted: number; more: boolean }>(
    sql`select deleted, more from prune_dataset_history_batch(${now.toISOString()}::timestamptz, ${batch})`,
  );
  return { deleted: row?.deleted ?? 0, more: row?.more ?? false };
}

/** Rows deleted by one pruneDatasetHistoryBatch call. */
export async function pruneDatasetHistory(
  db: Db | Transaction,
  now = new Date(),
  batch = 10_000,
): Promise<number> {
  return (await pruneDatasetHistoryBatch(db, now, batch)).deleted;
}

/** Legacy values remain aggregated facts; no fabricated raw events or loss of dimensions. */
export async function listObservationDatasets(
  tx: Transaction,
  workspaceId: string,
  options: {
    limit?: number | null;
    connectionId?: string;
    metricDefinitionId?: string;
    metricKey?: string;
  } = {},
) {
  const { entries, truncated } = await observationDescriptors(
    tx,
    workspaceId,
    options,
  );
  if (truncated) return fail("dataset_catalog_limit");
  return entries;
}

/**
 * Bounded source-picker listing: an oversized legacy catalog returns its
 * first `limit` entries and `truncated: true` instead of failing.
 */
export async function listObservationCatalog(
  tx: Transaction,
  workspaceId: string,
  limit: number,
) {
  return observationDescriptors(tx, workspaceId, { limit });
}

async function observationDescriptors(
  tx: Transaction,
  workspaceId: string,
  options: {
    limit?: number | null;
    connectionId?: string;
    metricDefinitionId?: string;
    metricKey?: string;
  },
) {
  const limit = options.limit ?? null;
  if (limit !== null && (!Number.isSafeInteger(limit) || limit < 1))
    return fail("dataset_catalog_limit_invalid");
  const found = await tx.execute<{
    connection_id: string;
    metric_id: string;
    key: string;
    name: string;
    kind: string;
    unit: string;
    granularity: string;
    dimensions: string[];
  }>(sql`select c.id as connection_id,m.id as metric_id,m.key,m.name,m.kind,m.unit,m.granularity,m.dimensions
    from connections c join metric_definitions m on m.connector_id=c.connector_id
    where c.workspace_id=${workspaceId}
    ${options.connectionId ? sql`and c.id=${options.connectionId}` : sql``}
    ${options.metricDefinitionId ? sql`and m.id=${options.metricDefinitionId}` : sql``}
    ${options.metricKey ? sql`and m.key=${options.metricKey}` : sql``}
    order by c.id,m.key ${limit === null ? sql`` : sql`limit ${limit + 1}`}`);
  const truncated = limit !== null && found.length > limit;
  const rows = truncated ? found.slice(0, limit) : found;
  const entries = rows.map((row) => ({
    id: `observation:${row.connection_id}:${row.metric_id}`,
    connectionId: row.connection_id,
    metricDefinitionId: row.metric_id,
    metricKey: row.key,
    aggregated: true as const,
    retentionManagedBy: "legacy-observations" as const,
    kind: row.kind,
    unit: row.unit,
    granularity: row.granularity,
    definition: sourceDatasetSchema.parse({
      key: `observation.${row.metric_id}`,
      name: row.name,
      version: 1,
      grain: `one ${row.granularity} ${row.kind} observation per dimension combination`,
      mode: "upsert",
      keyFields: ["time", "series"],
      reportingField: "time",
      ...(row.granularity === "day" ? {} : { reportingTimeZone: "UTC" }),
      fields: [
        {
          id: "series",
          name: "Series identity",
          type: "string",
          nullable: false,
          classification: "internal",
        },
        {
          id: "time",
          name: "Reporting time",
          type: row.granularity === "day" ? "date" : "timestamp",
          nullable: false,
          classification: "internal",
        },
        {
          id: "value",
          name: row.name,
          type: "number",
          nullable: false,
          classification: "internal",
        },
        ...row.dimensions.map((d) => ({
          id: "dimension." + createHash("sha256").update(d).digest("hex"),
          name: d,
          type: "string",
          nullable: true,
          classification: "internal",
        })),
      ],
    }),
  }));
  return { entries, truncated };
}

/** Rebuild a retained refresh without another network call. Bounded and tenant scoped. */
export async function replayDatasetRefresh(
  tx: Transaction,
  input: {
    workspaceId: string;
    datasetId: string;
    sourceRefreshKey: string;
    newRefreshKey: string;
    now?: Date;
  },
) {
  if (input.sourceRefreshKey === input.newRefreshKey)
    return fail("dataset_replay_key_conflict");
  const now = input.now ?? new Date();
  const [source] = await tx
    .select({
      refresh: dataRefreshes,
      dataset: dataDatasets,
      version: dataSchemaVersions,
    })
    .from(dataRefreshes)
    .innerJoin(
      dataDatasets,
      and(
        eq(dataDatasets.id, dataRefreshes.datasetId),
        eq(dataDatasets.workspaceId, dataRefreshes.workspaceId),
      ),
    )
    .innerJoin(
      dataSchemaVersions,
      and(
        eq(dataSchemaVersions.datasetId, dataRefreshes.datasetId),
        eq(dataSchemaVersions.workspaceId, dataRefreshes.workspaceId),
        eq(dataSchemaVersions.version, dataRefreshes.schemaVersion),
      ),
    )
    .where(
      and(
        eq(dataRefreshes.workspaceId, input.workspaceId),
        eq(dataRefreshes.datasetId, input.datasetId),
        eq(dataRefreshes.refreshKey, input.sourceRefreshKey),
      ),
    )
    .for("update", { of: dataRefreshes });
  if (
    !source ||
    !source.refresh.complete ||
    (source.refresh.expiresAt !== null && source.refresh.expiresAt <= now)
  )
    return fail("dataset_replay_unavailable");
  const pages = await tx
    .select()
    .from(dataPages)
    .where(
      and(
        eq(dataPages.workspaceId, input.workspaceId),
        eq(dataPages.refreshId, source.refresh.id),
      ),
    )
    .orderBy(asc(dataPages.sequence));
  if (pages.length !== source.refresh.pageCount)
    return fail("dataset_replay_unavailable");
  let result: {
    datasetId: string;
    generationId: string | null;
    replayed: boolean;
  } | null = null;
  for (const p of pages)
    result = await ingestDatasetPage(tx, {
      workspaceId: input.workspaceId,
      connectionId: source.dataset.connectionId,
      kind: source.dataset.kind === "manual" ? "manual" : "source",
      definition: sourceDatasetSchema.parse(source.version.definition),
      page: { ...(p.payload as DatasetPage), refreshKey: input.newRefreshKey },
      now,
      retainedSource: {
        collectedAt: source.refresh.sourceCollectedAt,
        expiresAt: source.refresh.expiresAt,
      },
    });
  return result;
}

/** Read existing observation facts through the dataset shape, without re-ingestion. */
export async function readObservationDataset(
  tx: Transaction,
  input: {
    workspaceId: string;
    connectionId: string;
    metricDefinitionId: string;
    from: Date;
    toExclusive: Date;
    limit?: number | null;
  },
) {
  const limit =
    input.limit === undefined ? DATASET_LIMITS.previewRows : input.limit;
  if (
    (limit !== null && (!Number.isSafeInteger(limit) || limit < 1)) ||
    !Number.isFinite(input.from.getTime()) ||
    !Number.isFinite(input.toExclusive.getTime()) ||
    input.from >= input.toExclusive
  )
    return fail("dataset_observation_query_invalid");
  const [dataset] = await listObservationDatasets(tx, input.workspaceId, {
    connectionId: input.connectionId,
    metricDefinitionId: input.metricDefinitionId,
    limit: 1,
  });
  if (!dataset) return null;
  const found = await tx.execute<{
    value: number;
    dimensions: Record<string, string>;
    source_timestamp: Date;
    series_key: string;
  }>(
    sql`select value,dimensions,source_timestamp,series_key from observations where workspace_id=${input.workspaceId} and connection_id=${input.connectionId} and metric_definition_id=${input.metricDefinitionId} and source_timestamp >= ${input.from.toISOString()}::timestamptz and source_timestamp < ${input.toExclusive.toISOString()}::timestamptz order by source_timestamp,series_key limit ${limit === null ? sql`all` : sql`${limit + 1}`}`,
  );
  return {
    dataset,
    truncated: limit !== null && found.length > limit,
    rows: found.slice(0, limit ?? undefined).map((row) => {
      const at = new Date(row.source_timestamp).toISOString();
      const values: Record<string, unknown> = {
        time: dataset.granularity === "day" ? at.slice(0, 10) : at,
        series: row.series_key,
        value: row.value,
      };
      for (const field of dataset.definition.fields)
        if (field.id.startsWith("dimension."))
          values[field.id] = row.dimensions[field.name] ?? null;
      return values;
    }),
  };
}
