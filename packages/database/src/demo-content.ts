import { sql } from "drizzle-orm";
import { z } from "zod";

import type { Transaction } from "./context.js";

// The demo content of a workspace (#51, #308, #1397): the demo connection
// and the sample dashboard built from it. At most one per workspace: the
// API adds it under lockDemoContent, in the transaction that first looks
// for an existing one (findDemoContent), so two requests at once leave one
// copy. For netrics_app inside withWorkspace; the queries name the
// workspace again (defense in depth).

/** The connector of the demo connection. */
export const DEMO_CONNECTOR_ID = "demo";

const uuidSchema = z.uuid();

/**
 * The workspace's demo lock, held until the transaction ends. Its own lock
 * (a transaction-level advisory lock on the workspace id), not a lock on
 * the workspace row, so it waits for nothing but another demo request of
 * the same workspace.
 */
export async function lockDemoContent(
  tx: Transaction,
  workspaceId: string,
): Promise<void> {
  const name = `demo_content:${uuidSchema.parse(workspaceId)}`;
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${name}, 0))`,
  );
}

/**
 * The workspace's first demo connection (a builder draft does not count)
 * and the oldest unarchived dashboard with a widget reading it (null when
 * none is left); null when the workspace has no demo connection.
 */
export async function findDemoContent(
  tx: Transaction,
  workspaceId: string,
): Promise<{ connectionId: string; dashboardId: string | null } | null> {
  const workspace = uuidSchema.parse(workspaceId);
  const rows = await tx.execute<{
    connection_id: string;
    dashboard_id: string | null;
  }>(sql`
    select c.id as connection_id,
      (select d.id from dashboards d
        where d.workspace_id = ${workspace}::uuid
          and d.archived_at is null
          and exists (
            select 1 from dashboard_widgets w
            where w.workspace_id = ${workspace}::uuid
              and w.dashboard_id = d.id
              and w.connection_id = c.id)
        order by d.created_at, d.id
        limit 1) as dashboard_id
    from connections c
    where c.workspace_id = ${workspace}::uuid
      and c.connector_id = ${DEMO_CONNECTOR_ID}
      and c.status <> 'draft'
    order by c.created_at, c.id
    limit 1`);
  const row = rows[0];
  return row
    ? { connectionId: row.connection_id, dashboardId: row.dashboard_id }
    : null;
}
