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

/**
 * A database whose name says it may be thrown away: `netrics_dev`,
 * `netrics_e2e…`, `netrics_test…` or a lane's `netrics_s<stage>…`. Never
 * `netrics` (the local default and the self-hosted one) nor any other
 * kept database (a demo, a copy of real data).
 */
export const THROWAWAY_DATABASE = /^netrics_(dev|e2e|test|s\d+)(_[a-z0-9_]+)?$/;

/**
 * ownerUrl, for runs that create accounts and workspaces through the
 * servers as well (the development-mode journeys, #1241): refused unless
 * the database's name marks it as throwaway (THROWAWAY_DATABASE).
 */
export function throwawayOwnerUrl(): string {
  const owner = ownerUrl();
  const name = new URL(owner).pathname.replace(/^\//, "");
  if (!THROWAWAY_DATABASE.test(name))
    throw new Error(
      `The database "${name}" is not named as a throwaway one (netrics_dev, netrics_e2e…, netrics_test…, netrics_s<n>…): this run creates accounts, workspaces and projects in it. Point DATABASE_URL and DATABASE_MIGRATION_URL at a database of its own (#1241).`,
    );
  return owner;
}
