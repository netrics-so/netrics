import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import type { Db, Transaction } from "./context.js";
import { createWorkspaceInTransaction, hasSqlstate } from "./context.js";
import {
  claimIdempotencyKey,
  recordIdempotencyKey,
} from "./idempotency-keys.js";
import * as schema from "./schema.js";

export type Membership = typeof schema.memberships.$inferSelect;
export type Project = typeof schema.projects.$inferSelect;
export type Workspace = typeof schema.workspaces.$inferSelect;
export type AuditEvent = typeof schema.auditEvents.$inferSelect;

export interface AuditEventInput {
  workspaceId: string | null;
  actorUserId: string | null;
  action: string;
  target?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Appends an audit event inside an existing transaction, so the audit row is
 * atomic with the mutation it records.
 */
export async function insertAuditEvent(
  tx: Transaction,
  event: AuditEventInput,
): Promise<void> {
  await tx.insert(schema.auditEvents).values({
    workspaceId: event.workspaceId,
    actorUserId: event.actorUserId,
    action: event.action,
    target: event.target ?? "",
    metadata: event.metadata ?? {},
  });
}

/**
 * Appends an installation-level audit event (workspace_id NULL, e.g.
 * auth.login). The audit_events INSERT policy has no tenant requirement, so
 * no context is needed.
 */
export async function insertInstallationAuditEvent(
  db: Db,
  event: Omit<AuditEventInput, "workspaceId">,
): Promise<void> {
  await db.insert(schema.auditEvents).values({
    workspaceId: null,
    actorUserId: event.actorUserId,
    action: event.action,
    target: event.target ?? "",
    metadata: event.metadata ?? {},
  });
}

/**
 * Creates a workspace with `ownerUserId` as owner and records
 * workspace.created, all in one transaction (create_workspace() adopts the
 * new workspace as the transaction's tenant context).
 */
export async function createWorkspaceWithOwner(
  db: Db,
  input: { name: string; ownerUserId: string; timeZone?: string },
): Promise<Workspace> {
  return db.transaction((tx) => createWorkspaceWithOwnerIn(tx, input));
}

async function createWorkspaceWithOwnerIn(
  tx: Transaction,
  input: { name: string; ownerUserId: string; timeZone?: string },
): Promise<Workspace> {
  const workspaceId = await createWorkspaceInTransaction(tx, input);
  await insertAuditEvent(tx, {
    workspaceId,
    actorUserId: input.ownerUserId,
    action: "workspace.created",
    target: workspaceId,
    metadata: { name: input.name },
  });
  const workspace = await findWorkspace(tx, workspaceId);
  if (!workspace) {
    throw new Error("create_workspace left no readable workspace row");
  }
  return workspace;
}

/** A create under an idempotency key: made now, made before, or refused. */
export type KeyedCreate<T> =
  | { kind: "created"; value: T }
  | { kind: "repeat"; resourceId: string }
  | { kind: "reused" };

/**
 * createWorkspaceWithOwner under an idempotency key (#1363): the key is
 * claimed, the workspace made and the key recorded in one transaction.
 * The transaction has no tenant context of its own (create_workspace()
 * adopts the new workspace as app.workspace_id only after it inserts the
 * row), so the creator is set as app.user_id first: the key row has no
 * workspace and is read and written under the user-scoped policy.
 */
export async function createWorkspaceWithKey(
  db: Db,
  input: { name: string; ownerUserId: string; timeZone?: string },
  idempotency: { key: string; fingerprint: string },
): Promise<KeyedCreate<Workspace>> {
  const ownerUserId = z.uuid().parse(input.ownerUserId);
  const keyInput = {
    key: idempotency.key,
    fingerprint: idempotency.fingerprint,
    route: "workspaces.create" as const,
    userId: ownerUserId,
    workspaceId: null,
  };
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.user_id', ${ownerUserId}, true)`,
    );
    const claim = await claimIdempotencyKey(tx, keyInput);
    if (claim.kind !== "new") return claim;
    const workspace = await createWorkspaceWithOwnerIn(tx, input);
    await recordIdempotencyKey(tx, { ...keyInput, resourceId: workspace.id });
    return { kind: "created", value: workspace };
  });
}

export async function findWorkspace(
  tx: Transaction,
  workspaceId: string,
): Promise<Workspace | null> {
  const rows = await tx
    .select()
    .from(schema.workspaces)
    .where(eq(schema.workspaces.id, workspaceId))
    .limit(1);
  return rows[0] ?? null;
}

export async function updateWorkspace(
  tx: Transaction,
  workspaceId: string,
  changes: {
    name?: string;
    timeZone?: string;
    displayCurrency?: string | null;
    screenLocale?: string | null;
  },
): Promise<Workspace | null> {
  const rows = await tx
    .update(schema.workspaces)
    .set(changes)
    .where(eq(schema.workspaces.id, workspaceId))
    .returning();
  return rows[0] ?? null;
}

export async function findMembership(
  tx: Transaction,
  workspaceId: string,
  userId: string,
): Promise<Membership | null> {
  const rows = await tx
    .select()
    .from(schema.memberships)
    .where(
      and(
        eq(schema.memberships.workspaceId, workspaceId),
        eq(schema.memberships.userId, userId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export interface MemberDetails {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  role: string;
  createdAt: Date;
}

/**
 * Lists members with their installation-level user details. Runs inside a
 * workspace context; users has no RLS, so the join is tenant-safe (only
 * members of the current workspace are returned).
 */
export async function listMembers(
  tx: Transaction,
  workspaceId: string,
): Promise<MemberDetails[]> {
  return tx
    .select({
      id: schema.memberships.id,
      userId: schema.memberships.userId,
      email: schema.users.email,
      displayName: schema.users.displayName,
      role: schema.memberships.role,
      createdAt: schema.memberships.createdAt,
    })
    .from(schema.memberships)
    .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
    .where(eq(schema.memberships.workspaceId, workspaceId));
}

export async function addMembership(
  tx: Transaction,
  input: { workspaceId: string; userId: string; role: string },
): Promise<Membership> {
  const rows = await tx
    .insert(schema.memberships)
    .values({
      workspaceId: input.workspaceId,
      userId: input.userId,
      role: input.role,
    })
    .returning();
  const row = rows[0];
  if (!row) {
    throw new Error("membership insert returned no row");
  }
  return row;
}

export async function updateMembershipRole(
  tx: Transaction,
  input: { workspaceId: string; userId: string; role: string },
): Promise<Membership | null> {
  const rows = await tx
    .update(schema.memberships)
    .set({ role: input.role })
    .where(
      and(
        eq(schema.memberships.workspaceId, input.workspaceId),
        eq(schema.memberships.userId, input.userId),
      ),
    )
    .returning();
  return rows[0] ?? null;
}

export async function deleteMembership(
  tx: Transaction,
  input: { workspaceId: string; userId: string },
): Promise<boolean> {
  const rows = await tx
    .delete(schema.memberships)
    .where(
      and(
        eq(schema.memberships.workspaceId, input.workspaceId),
        eq(schema.memberships.userId, input.userId),
      ),
    )
    .returning({ id: schema.memberships.id });
  return rows.length > 0;
}

export async function setActiveProject(
  tx: Transaction,
  input: { workspaceId: string; userId: string; projectId: string | null },
): Promise<void> {
  await tx
    .update(schema.memberships)
    .set({ activeProjectId: input.projectId })
    .where(
      and(
        eq(schema.memberships.workspaceId, input.workspaceId),
        eq(schema.memberships.userId, input.userId),
      ),
    );
}

export async function createProject(
  tx: Transaction,
  input: { workspaceId: string; name: string },
): Promise<Project> {
  const rows = await tx
    .insert(schema.projects)
    .values({ workspaceId: input.workspaceId, name: input.name })
    .returning();
  const row = rows[0];
  if (!row) {
    throw new Error("project insert returned no row");
  }
  return row;
}

export async function listProjects(
  tx: Transaction,
  workspaceId: string,
): Promise<Project[]> {
  return tx
    .select()
    .from(schema.projects)
    .where(eq(schema.projects.workspaceId, workspaceId))
    .orderBy(schema.projects.createdAt);
}

export async function findProject(
  tx: Transaction,
  workspaceId: string,
  projectId: string,
): Promise<Project | null> {
  const rows = await tx
    .select()
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, projectId),
        eq(schema.projects.workspaceId, workspaceId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function renameProject(
  tx: Transaction,
  input: { workspaceId: string; projectId: string; name: string },
): Promise<Project | null> {
  const rows = await tx
    .update(schema.projects)
    .set({ name: input.name })
    .where(
      and(
        eq(schema.projects.id, input.projectId),
        eq(schema.projects.workspaceId, input.workspaceId),
      ),
    )
    .returning();
  return rows[0] ?? null;
}

/**
 * Archives (archived_at = now) or unarchives (null) a project. Archiving an
 * archived project keeps its first archived_at. A state flip clears every
 * member's active project pointing at it (#641). Null when the project is not
 * in this workspace; `changed` says whether this call flipped the state (the
 * update only matches a project in the other state, so of two concurrent
 * calls only one reports a change).
 */
export async function setProjectArchived(
  tx: Transaction,
  input: {
    workspaceId: string;
    projectId: string;
    archived: boolean;
    now: Date;
  },
): Promise<(Project & { changed: boolean }) | null> {
  const rows = await tx
    .update(schema.projects)
    .set({ archivedAt: input.archived ? input.now : null })
    .where(
      and(
        eq(schema.projects.id, input.projectId),
        eq(schema.projects.workspaceId, input.workspaceId),
        input.archived
          ? isNull(schema.projects.archivedAt)
          : isNotNull(schema.projects.archivedAt),
      ),
    )
    .returning();
  if (rows[0]) {
    // Archiving ends the project as anyone's active project for good
    // (#641): the stored choice is cleared, so un-archiving never switches
    // members back to it. Clearing on unarchive too covers choices stored
    // before this rule.
    await tx
      .update(schema.memberships)
      .set({ activeProjectId: null })
      .where(
        and(
          eq(schema.memberships.workspaceId, input.workspaceId),
          eq(schema.memberships.activeProjectId, input.projectId),
        ),
      );
    return { ...rows[0], changed: true };
  }
  const current = await findProject(tx, input.workspaceId, input.projectId);
  return current ? { ...current, changed: false } : null;
}

export async function deleteProject(
  tx: Transaction,
  input: { workspaceId: string; projectId: string },
): Promise<boolean> {
  const rows = await tx
    .delete(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.projectId),
        eq(schema.projects.workspaceId, input.workspaceId),
      ),
    )
    .returning({ id: schema.projects.id });
  return rows.length > 0;
}

export async function listAuditEvents(
  tx: Transaction,
  workspaceId: string,
  limit = 100,
): Promise<AuditEvent[]> {
  return tx
    .select()
    .from(schema.auditEvents)
    .where(eq(schema.auditEvents.workspaceId, workspaceId))
    .orderBy(desc(schema.auditEvents.createdAt))
    .limit(limit);
}

export type DeleteWorkspaceOutcome =
  "deleted" | "not_found" | "forbidden" | "name_mismatch";

/**
 * Deletes the transaction's workspace as its user (#839; call inside
 * withWorkspace with a userId): delete_workspace() checks under the
 * workspace row lock that the user is an owner and `name` is the
 * workspace's name, then ends every way into the workspace, records an
 * installation-level audit event and queues the `workspace.purge` job that
 * removes the data (migration 0094). It needs a read committed transaction,
 * and fails (isLastWorkspaceError) when the workspace is the user's only
 * one: no membership, in any role, of another workspace that is not
 * deleted (#855, migration 0095).
 */
export async function deleteWorkspace(
  tx: Transaction,
  name: string,
  options: {
    /**
     * What is left of the caller's deadline now, in milliseconds (at most
     * 10 seconds count). One statement turns it into an instant on the
     * database's clock, which delete_workspace() then measures against:
     * it starts no statement after that instant, so it does not mark the
     * workspace deleted after it, and each of its lock waits ends by it
     * (55P03, lock_not_available). The same statement sets
     * statement_timeout to the same remainder, which ends the call should
     * it still be working (57014, query_canceled), and stays set for the
     * rest of the transaction, which should end with this call. Either
     * way nothing is deleted: isDeletionOutOfTime().
     *
     * The slack is the two round trips involved, nothing else: the instant
     * is fixed when that statement reaches the database (not when
     * `remainingMs` was read), and the statement timeout counts from when
     * the call reaches it, one round trip later.
     */
    remainingMs?: number;
  } = {},
): Promise<DeleteWorkspaceOutcome> {
  if (options.remainingMs !== undefined) {
    const remainingMs = Math.min(
      10_000,
      Math.max(1, Math.floor(options.remainingMs)),
    );
    // One statement, on the database's clock at one moment: the instant
    // (microseconds since the epoch, a number that reads back the same
    // under every DateStyle and TimeZone) and the statement timeout. The
    // call follows at once; the round trip between the two is the slack.
    await tx.execute(
      sql`select set_config(
              'app.workspace_delete_deadline',
              (floor(extract(epoch from t.now) * 1000000)::bigint
                + ${remainingMs}::bigint * 1000)::text,
              true
            ),
            set_config('statement_timeout', ${remainingMs}::integer::text, true)
          from (select clock_timestamp() as now) t`,
    );
  }
  const rows = await tx.execute<{ outcome: DeleteWorkspaceOutcome }>(
    sql`select delete_workspace(${name}) as outcome`,
  );
  const outcome = rows[0]?.outcome;
  if (!outcome) {
    throw new Error("delete_workspace returned no row");
  }
  return outcome;
}

/**
 * Whether a deleteWorkspace() call ended because its time ran out, waiting
 * for a lock (55P03) or still working (57014): nothing was deleted.
 */
export function isDeletionOutOfTime(error: unknown): boolean {
  return hasSqlstate(error, "55P03") || hasSqlstate(error, "57014");
}

/** The job that removes a deleted workspace's data (#839). */
export const WORKSPACE_PURGE_JOB = "workspace.purge";

/**
 * Queues a purge for every deleted workspace that has no live one (scheduler
 * role; enqueue_workspace_purges is SECURITY DEFINER, migration 0094).
 * Returns the number of jobs queued.
 */
export async function enqueueWorkspacePurges(
  schedulerDb: Db | Transaction,
  batch = 100,
): Promise<number> {
  const [row] = await schedulerDb.execute<{ queued: number }>(
    sql`select enqueue_workspace_purges(${batch}) as queued`,
  );
  return row?.queued ?? 0;
}
