import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  sql,
} from "drizzle-orm";

import type { Transaction } from "./context.js";
import { projectFilterSql, type ProjectFilter } from "./project-filter.js";
import * as schema from "./schema.js";

// Custom API definitions (milestone 13, #803), as netrics_app inside
// withWorkspace. Every query names the workspace explicitly on top of RLS.
// Documents are validated by the caller (connector SDK); here they are
// opaque JSON. Versions are immutable: a change inserts the next version.

export type CustomApiDefinitionRow =
  typeof schema.customApiDefinitions.$inferSelect;
export type CustomApiDefinitionVersionRow =
  typeof schema.customApiDefinitionVersions.$inferSelect;

export interface CustomApiDefinitionWithVersion {
  definition: CustomApiDefinitionRow;
  /** The definition's current version. */
  version: CustomApiDefinitionVersionRow;
  /** The workspace's connections pinned to any version of the definition. */
  connectionCount: number;
}

export interface CustomApiVersionContent {
  createdBy: string | null;
  document: Record<string, unknown>;
  documentSha256: string;
  schemaVersion: number;
  datasetVersions: Record<string, number>;
}

export interface NewCustomApiDefinition extends CustomApiVersionContent {
  id: string;
  projectId: string | null;
  name: string;
}

export interface NewCustomApiDefinitionVersion extends CustomApiVersionContent {
  /** The version the change was made from; must still be current. */
  baseVersion: number;
  name: string;
}

const definitions = schema.customApiDefinitions;
const versions = schema.customApiDefinitionVersions;
const connections = schema.connections;

function definitionScope(workspaceId: string, definitionId: string) {
  return and(
    eq(definitions.workspaceId, workspaceId),
    eq(definitions.id, definitionId),
  );
}

/** Connections pinned to any version of each definition, by definition id. */
async function connectionCounts(
  tx: Transaction,
  workspaceId: string,
  definitionIds: string[],
): Promise<Map<string, number>> {
  if (definitionIds.length === 0) {
    return new Map();
  }
  const rows = await tx
    .select({ definitionId: versions.definitionId, count: count() })
    .from(connections)
    .innerJoin(
      versions,
      and(
        eq(versions.id, connections.customApiDefinitionVersionId),
        eq(versions.workspaceId, connections.workspaceId),
      ),
    )
    .where(
      and(
        eq(connections.workspaceId, workspaceId),
        eq(versions.workspaceId, workspaceId),
        inArray(versions.definitionId, definitionIds),
      ),
    )
    .groupBy(versions.definitionId);
  return new Map(rows.map((row) => [row.definitionId, Number(row.count)]));
}

async function withCurrentVersions(
  tx: Transaction,
  workspaceId: string,
  rows: Array<{
    definition: CustomApiDefinitionRow;
    version: CustomApiDefinitionVersionRow;
  }>,
): Promise<CustomApiDefinitionWithVersion[]> {
  const counts = await connectionCounts(
    tx,
    workspaceId,
    rows.map((row) => row.definition.id),
  );
  return rows.map((row) => ({
    ...row,
    connectionCount: counts.get(row.definition.id) ?? 0,
  }));
}

function selectWithCurrentVersion(tx: Transaction, workspaceId: string) {
  return tx
    .select({ definition: definitions, version: versions })
    .from(definitions)
    .innerJoin(
      versions,
      and(
        eq(versions.definitionId, definitions.id),
        eq(versions.workspaceId, workspaceId),
        eq(versions.version, definitions.currentVersion),
      ),
    )
    .$dynamic();
}

/** Inserts the definition with its version 1. */
export async function insertCustomApiDefinition(
  tx: Transaction,
  workspaceId: string,
  input: NewCustomApiDefinition,
): Promise<CustomApiDefinitionWithVersion> {
  const [definition] = await tx
    .insert(definitions)
    .values({
      id: input.id,
      workspaceId,
      projectId: input.projectId,
      name: input.name,
      currentVersion: 1,
      createdBy: input.createdBy,
    })
    .returning();
  if (!definition) {
    throw new Error("custom API definition insert returned no row");
  }
  const [version] = await tx
    .insert(versions)
    .values({
      workspaceId,
      definitionId: input.id,
      version: 1,
      schemaVersion: input.schemaVersion,
      document: input.document,
      documentSha256: input.documentSha256,
      datasetVersions: input.datasetVersions,
      createdBy: input.createdBy,
    })
    .returning();
  if (!version) {
    throw new Error("custom API definition version insert returned no row");
  }
  return { definition, version, connectionCount: 0 };
}

/**
 * Inserts the next version and makes it current. Locks the definition row,
 * so of two concurrent changes from the same base exactly one wins and the
 * other answers "stale". Null when the definition is not in the workspace.
 * Archived definitions are the caller's to refuse.
 */
export async function insertCustomApiDefinitionVersion(
  tx: Transaction,
  workspaceId: string,
  definitionId: string,
  input: NewCustomApiDefinitionVersion,
): Promise<CustomApiDefinitionWithVersion | "stale" | null> {
  const [locked] = await tx
    .select()
    .from(definitions)
    .where(definitionScope(workspaceId, definitionId))
    .for("update");
  if (!locked) {
    return null;
  }
  if (locked.currentVersion !== input.baseVersion) {
    return "stale";
  }
  const next = locked.currentVersion + 1;
  const [version] = await tx
    .insert(versions)
    .values({
      workspaceId,
      definitionId,
      version: next,
      schemaVersion: input.schemaVersion,
      document: input.document,
      documentSha256: input.documentSha256,
      datasetVersions: input.datasetVersions,
      createdBy: input.createdBy,
    })
    .returning();
  if (!version) {
    throw new Error("custom API definition version insert returned no row");
  }
  const [definition] = await tx
    .update(definitions)
    .set({ currentVersion: next, name: input.name, updatedAt: sql`now()` })
    .where(definitionScope(workspaceId, definitionId))
    .returning();
  if (!definition) {
    throw new Error("custom API definition update returned no row");
  }
  const counts = await connectionCounts(tx, workspaceId, [definitionId]);
  return {
    definition,
    version,
    connectionCount: counts.get(definitionId) ?? 0,
  };
}

/** The workspace's definitions with their current versions, by name. */
export async function listCustomApiDefinitions(
  tx: Transaction,
  workspaceId: string,
  options: { includeArchived: boolean } & ProjectFilter,
): Promise<CustomApiDefinitionWithVersion[]> {
  const rows = await selectWithCurrentVersion(tx, workspaceId)
    .where(
      and(
        eq(definitions.workspaceId, workspaceId),
        eq(definitions.status, "ready"),
        options.includeArchived ? undefined : isNull(definitions.archivedAt),
        projectFilterSql(definitions.projectId, workspaceId, options),
      ),
    )
    .orderBy(asc(sql`lower(${definitions.name})`), asc(definitions.createdAt));
  return withCurrentVersions(tx, workspaceId, rows);
}

export async function findCustomApiDefinition(
  tx: Transaction,
  workspaceId: string,
  definitionId: string,
): Promise<CustomApiDefinitionWithVersion | null> {
  const rows = await selectWithCurrentVersion(tx, workspaceId)
    .where(
      and(
        definitionScope(workspaceId, definitionId),
        eq(definitions.status, "ready"),
      ),
    )
    .limit(1);
  const [found] = await withCurrentVersions(tx, workspaceId, rows);
  return found ?? null;
}

export async function findCustomApiDefinitionVersion(
  tx: Transaction,
  workspaceId: string,
  definitionId: string,
  version: number,
): Promise<CustomApiDefinitionVersionRow | null> {
  const [row] = await tx
    .select()
    .from(versions)
    .where(
      and(
        eq(versions.workspaceId, workspaceId),
        eq(versions.definitionId, definitionId),
        eq(versions.version, version),
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Stream key → the highest dataset version any version of the definition
 * gave it, removed streams included (dataset versions are monotonic per key
 * for the life of a definition).
 */
export async function customApiDatasetVersionHighWater(
  tx: Transaction,
  workspaceId: string,
  definitionId: string,
): Promise<Record<string, number>> {
  const rows = await tx.execute<{ key: string; version: number }>(sql`
    select entry.key as key, max((entry.value)::integer) as version
    from ${versions},
      jsonb_each_text(${versions.datasetVersions}) as entry
    where ${versions.workspaceId} = ${workspaceId}
      and ${versions.definitionId} = ${definitionId}
    group by entry.key`);
  return Object.fromEntries(
    [...rows].map((row) => [row.key, Number(row.version)]),
  );
}

/**
 * Moves the definition to another project, archives it (a date) or
 * restores it (null, #1189).
 */
export async function updateCustomApiDefinition(
  tx: Transaction,
  workspaceId: string,
  definitionId: string,
  changes: { projectId?: string | null; archivedAt?: Date | null },
): Promise<CustomApiDefinitionRow | null> {
  const [row] = await tx
    .update(definitions)
    .set({
      ...(changes.projectId !== undefined
        ? { projectId: changes.projectId }
        : {}),
      ...(changes.archivedAt !== undefined
        ? { archivedAt: changes.archivedAt }
        : {}),
      updatedAt: sql`now()`,
    })
    .where(definitionScope(workspaceId, definitionId))
    .returning();
  return row ?? null;
}

/**
 * Archives or restores a definition in one guarded statement (#1197): the
 * row changes only from the other state, so of two calls at once one
 * changes it and the other gets null (it waits for the first's row lock,
 * then its condition no longer holds). The caller writes the audit event
 * only for a change, so the audit log never disagrees with the row.
 */
export async function setCustomApiDefinitionArchived(
  tx: Transaction,
  workspaceId: string,
  definitionId: string,
  archived: boolean,
): Promise<CustomApiDefinitionRow | null> {
  const [row] = await tx
    .update(definitions)
    .set({
      archivedAt: archived ? sql`now()` : null,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        definitionScope(workspaceId, definitionId),
        eq(definitions.status, "ready"),
        archived
          ? isNull(definitions.archivedAt)
          : isNotNull(definitions.archivedAt),
      ),
    )
    .returning();
  return row ?? null;
}

/**
 * Serialises a workspace's count-then-insert against a custom API limit
 * (definitions, custom-api connections, builder drafts): a transaction
 * advisory lock per workspace and limit, held until the transaction ends.
 * Take it before counting and insert in the same transaction, so two
 * concurrent creates cannot both pass the count.
 */
export async function lockCustomApiLimit(
  tx: Transaction,
  workspaceId: string,
  limit: "definitions" | "connections" | "drafts",
): Promise<void> {
  const name = `custom_api_${limit}:${workspaceId}`;
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${name}, 0))`,
  );
}

/** The workspace's definitions that are not archived. */
export async function countCustomApiDefinitions(
  tx: Transaction,
  workspaceId: string,
): Promise<number> {
  const [row] = await tx
    .select({ count: count() })
    .from(definitions)
    .where(
      and(
        eq(definitions.workspaceId, workspaceId),
        isNull(definitions.archivedAt),
      ),
    );
  return Number(row?.count ?? 0);
}

/** The workspace's custom-api connections, drafts not counted. */
export async function countCustomApiConnections(
  tx: Transaction,
  workspaceId: string,
): Promise<number> {
  const [row] = await tx
    .select({ count: count() })
    .from(connections)
    .where(
      and(
        eq(connections.workspaceId, workspaceId),
        eq(connections.connectorId, "custom-api"),
        // Drafts of the builder are not connections yet (#806).
        ne(connections.status, "draft"),
      ),
    );
  return Number(row?.count ?? 0);
}

/** One entry of a definition's version history (#808). */
export interface CustomApiDefinitionVersionEntry {
  id: string;
  version: number;
  document: unknown;
  createdAt: Date;
  /** Null when the author's account is gone. */
  author: { id: string; name: string } | null;
}

/**
 * Up to `limit` versions, newest first, older than `before` when given.
 * users has no RLS (installation-level), so joining it is tenant-safe: the
 * versions are filtered by workspace.
 */
export async function listCustomApiDefinitionVersions(
  tx: Transaction,
  workspaceId: string,
  definitionId: string,
  options: { before?: number; limit: number },
): Promise<CustomApiDefinitionVersionEntry[]> {
  const rows = await tx
    .select({
      id: versions.id,
      version: versions.version,
      document: versions.document,
      createdAt: versions.createdAt,
      authorId: schema.users.id,
      authorName: schema.users.displayName,
    })
    .from(versions)
    .leftJoin(schema.users, eq(schema.users.id, versions.createdBy))
    .where(
      and(
        eq(versions.workspaceId, workspaceId),
        eq(versions.definitionId, definitionId),
        options.before !== undefined
          ? lt(versions.version, options.before)
          : undefined,
      ),
    )
    .orderBy(desc(versions.version))
    .limit(options.limit);
  return rows.map((row) => ({
    id: row.id,
    version: row.version,
    document: row.document,
    createdAt: row.createdAt,
    author:
      row.authorId !== null && row.authorName !== null
        ? { id: row.authorId, name: row.authorName }
        : null,
  }));
}

/** A version's stored hash, with its document when it is at an older schema version. */
export interface CustomApiDefinitionVersionHash {
  version: number;
  schemaVersion: number;
  documentSha256: string;
  /** Only for versions below `documentsBelowSchema`; null otherwise. */
  document: unknown;
}

/**
 * The versions from `from` through `through`, oldest first, for comparing
 * contents (#885): the stored hash of each, and the document of those
 * stored at a schema version below `documentsBelowSchema`, whose hash was
 * taken before an upgrade and is compared after upgrading the document
 * again. The caller bounds the range.
 */
export async function listCustomApiDefinitionVersionHashes(
  tx: Transaction,
  workspaceId: string,
  definitionId: string,
  options: { from: number; through: number; documentsBelowSchema: number },
): Promise<CustomApiDefinitionVersionHash[]> {
  return tx
    .select({
      version: versions.version,
      schemaVersion: versions.schemaVersion,
      documentSha256: versions.documentSha256,
      document: sql<unknown>`case when ${versions.schemaVersion} < ${options.documentsBelowSchema} then ${versions.document} end`,
    })
    .from(versions)
    .where(
      and(
        eq(versions.workspaceId, workspaceId),
        eq(versions.definitionId, definitionId),
        gte(versions.version, options.from),
        lte(versions.version, options.through),
      ),
    )
    .orderBy(asc(versions.version));
}

export interface CustomApiDefinitionConnectionRow {
  id: string;
  name: string;
  environmentId: string;
  version: number;
}

/** The workspace's connections pinned to any version of the definition (drafts aside). */
export async function listCustomApiDefinitionConnections(
  tx: Transaction,
  workspaceId: string,
  definitionId: string,
): Promise<CustomApiDefinitionConnectionRow[]> {
  const rows = await tx
    .select({
      id: connections.id,
      name: connections.name,
      environmentId: connections.customApiEnvironmentId,
      version: versions.version,
    })
    .from(connections)
    .innerJoin(
      versions,
      and(
        eq(versions.id, connections.customApiDefinitionVersionId),
        eq(versions.workspaceId, connections.workspaceId),
      ),
    )
    .where(
      and(
        eq(connections.workspaceId, workspaceId),
        eq(versions.workspaceId, workspaceId),
        eq(versions.definitionId, definitionId),
        ne(connections.status, "draft"),
      ),
    )
    .orderBy(asc(sql`lower(${connections.name})`), asc(connections.createdAt));
  return rows.map((row) => ({
    ...row,
    environmentId: row.environmentId ?? "",
  }));
}

// ------------------------------------------------------------------ drafts

/**
 * A draft's stored input (#1188): the builder's step and its record of
 * what was typed, opaque here and never holding a secret (the caller
 * checks it).
 */
export interface CustomApiDefinitionDraftContent {
  step: string;
  /** The shape version of `state` (absent in none stored so far). */
  version?: number;
  state: Record<string, unknown>;
}

export interface CustomApiDefinitionDraftRow {
  id: string;
  name: string;
  projectId: string | null;
  draft: CustomApiDefinitionDraftContent;
  createdAt: Date;
  updatedAt: Date;
}

function draftScope(workspaceId: string, definitionId: string) {
  return and(
    definitionScope(workspaceId, definitionId),
    eq(definitions.status, "draft"),
  );
}

function asDraft(row: CustomApiDefinitionRow): CustomApiDefinitionDraftRow {
  return {
    id: row.id,
    name: row.name,
    projectId: row.projectId,
    draft: row.draft as CustomApiDefinitionDraftContent,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Inserts a draft: no version, current_version 0. */
export async function insertCustomApiDefinitionDraft(
  tx: Transaction,
  workspaceId: string,
  input: {
    id: string;
    projectId: string | null;
    name: string;
    draft: CustomApiDefinitionDraftContent;
    createdBy: string | null;
  },
): Promise<CustomApiDefinitionDraftRow> {
  const [row] = await tx
    .insert(definitions)
    .values({
      id: input.id,
      workspaceId,
      projectId: input.projectId,
      name: input.name,
      status: "draft",
      draft: input.draft,
      currentVersion: 0,
      createdBy: input.createdBy,
    })
    .returning();
  if (!row) {
    throw new Error("custom API definition draft insert returned no row");
  }
  return asDraft(row);
}

/** The draft, or null when the id is not a draft of the workspace. */
export async function findCustomApiDefinitionDraft(
  tx: Transaction,
  workspaceId: string,
  definitionId: string,
): Promise<CustomApiDefinitionDraftRow | null> {
  const [row] = await tx
    .select()
    .from(definitions)
    .where(draftScope(workspaceId, definitionId))
    .limit(1);
  return row ? asDraft(row) : null;
}

/** Replaces a draft's input; null when it is not a draft (any more). */
export async function updateCustomApiDefinitionDraft(
  tx: Transaction,
  workspaceId: string,
  definitionId: string,
  changes: {
    name: string;
    projectId?: string | null;
    draft: CustomApiDefinitionDraftContent;
  },
): Promise<CustomApiDefinitionDraftRow | null> {
  const [row] = await tx
    .update(definitions)
    .set({
      name: changes.name,
      draft: changes.draft,
      ...(changes.projectId !== undefined
        ? { projectId: changes.projectId }
        : {}),
      updatedAt: sql`now()`,
    })
    .where(draftScope(workspaceId, definitionId))
    .returning();
  return row ? asDraft(row) : null;
}

/** Deletes a draft; null when the id is not a draft of the workspace. */
export async function deleteCustomApiDefinitionDraft(
  tx: Transaction,
  workspaceId: string,
  definitionId: string,
): Promise<CustomApiDefinitionDraftRow | null> {
  const [row] = await tx
    .delete(definitions)
    .where(draftScope(workspaceId, definitionId))
    .returning();
  return row ? asDraft(row) : null;
}

/**
 * Turns a draft into a definition: inserts version 1 and makes it ready,
 * the draft's input gone. Locks the row, so of two concurrent finishes
 * one wins; null when the id is not a draft (any more).
 */
export async function finishCustomApiDefinitionDraft(
  tx: Transaction,
  workspaceId: string,
  definitionId: string,
  input: CustomApiVersionContent & { name: string; projectId: string | null },
): Promise<CustomApiDefinitionWithVersion | null> {
  const [locked] = await tx
    .select({ id: definitions.id })
    .from(definitions)
    .where(draftScope(workspaceId, definitionId))
    .for("update");
  if (!locked) {
    return null;
  }
  const [definition] = await tx
    .update(definitions)
    .set({
      status: "ready",
      draft: null,
      currentVersion: 1,
      name: input.name,
      projectId: input.projectId,
      updatedAt: sql`now()`,
    })
    .where(definitionScope(workspaceId, definitionId))
    .returning();
  if (!definition) {
    throw new Error("custom API definition draft finish returned no row");
  }
  const [version] = await tx
    .insert(versions)
    .values({
      workspaceId,
      definitionId,
      version: 1,
      schemaVersion: input.schemaVersion,
      document: input.document,
      documentSha256: input.documentSha256,
      datasetVersions: input.datasetVersions,
      createdBy: input.createdBy,
    })
    .returning();
  if (!version) {
    throw new Error("custom API definition version insert returned no row");
  }
  return { definition, version, connectionCount: 0 };
}

/**
 * The workspace's drafts (never archived), by name, for lists: without
 * their input (`draft` is null here), which can be large.
 */
export async function listCustomApiDefinitionDrafts(
  tx: Transaction,
  workspaceId: string,
  options: ProjectFilter,
): Promise<CustomApiDefinitionRow[]> {
  return tx
    .select({ ...getTableColumns(definitions), draft: sql<null>`null` })
    .from(definitions)
    .where(
      and(
        eq(definitions.workspaceId, workspaceId),
        eq(definitions.status, "draft"),
        projectFilterSql(definitions.projectId, workspaceId, options),
      ),
    )
    .orderBy(asc(sql`lower(${definitions.name})`), asc(definitions.createdAt));
}
