import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { ownerUrl } from "./owner-db.ts";

/**
 * Gives the signed-in owner `role`; another account keeps the workspace
 * as its owner.
 */
export async function becomeRole(
  workspaceId: string,
  role: "admin" | "editor" | "viewer",
): Promise<void> {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const [other] = await sql<{ id: string }[]>`
      insert into users (email, display_name)
      values (${`e2e-owner-${randomUUID()}@example.com`}, 'Other owner')
      returning id`;
    await sql`
      insert into memberships (workspace_id, user_id, role)
      values (${workspaceId}, ${other!.id}, 'owner')`;
    await sql`
      update memberships set role = ${role}
      where workspace_id = ${workspaceId} and user_id <> ${other!.id}`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Makes the signed-in owner a viewer; another account keeps the workspace. */
export function becomeViewer(workspaceId: string): Promise<void> {
  return becomeRole(workspaceId, "viewer");
}
