/**
 * The owner connection of the journeys' database (as `pnpm db:migrate`
 * uses it): seeding reaches past the API and row-level security. The one
 * resolver of every e2e seed helper (#1094): DATABASE_MIGRATION_URL must
 * be set, and name the same database as DATABASE_URL (the servers' one),
 * so a run never writes into another database, such as the main local
 * one. No default.
 */
export function ownerUrl(): string {
  const owner = process.env.DATABASE_MIGRATION_URL;
  const app = process.env.DATABASE_URL;
  if (!owner || !app)
    throw new Error(
      "e2e seeding writes as the database owner: set DATABASE_MIGRATION_URL and DATABASE_URL to this run's own database (#1094).",
    );
  const name = (url: string) => new URL(url).pathname.replace(/^\//, "");
  if (name(owner) !== name(app))
    throw new Error(
      `DATABASE_MIGRATION_URL names the database "${name(owner)}" but DATABASE_URL "${name(app)}": seeding must write where the servers read (#1094).`,
    );
  return owner;
}
