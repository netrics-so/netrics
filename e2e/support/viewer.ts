import { randomUUID } from "node:crypto";
import postgres from "postgres";

const ownerUrl = () =>
  process.env.DATABASE_MIGRATION_URL ??
  "postgres://netrics:netrics@localhost:5433/netrics";

/** Makes the signed-in owner a viewer; another account keeps the workspace. */
export async function becomeViewer(workspaceId: string): Promise<void> {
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
      update memberships set role = 'viewer'
      where workspace_id = ${workspaceId} and user_id <> ${other!.id}`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}
