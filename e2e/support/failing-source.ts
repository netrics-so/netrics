import postgres from "postgres";

import { ownerUrl } from "./owner-db.ts";

/**
 * A source whose sign-in failed (auth_failed, never synced), so it needs
 * attention: for the Overview's attention Banner and its precedence. In
 * `projectId`, or in no project. Its credentials are no real envelope:
 * nothing ever reads them (the next sync is ten years away).
 */
export async function seedFailingSource(
  workspaceId: string,
  projectId: string | null,
  name = "Railway apps",
): Promise<string> {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into connections
        (workspace_id, project_id, connector_id, name, setup_pending,
         config, credentials_encrypted)
      values (${workspaceId}, ${projectId}, 'railway', ${name}, false,
        ${sql.json({})}, ${Buffer.from("not-a-real-envelope")})
      returning id`;
    await sql`
      insert into connection_state
        (connection_id, workspace_id, next_due_at, auth_state)
      values (${row!.id}, ${workspaceId}, now() + interval '10 years',
        'auth_failed')`;
    return row!.id;
  } finally {
    await sql.end({ timeout: 5 });
  }
}
