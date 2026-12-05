import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

// The built server's own job handler (`pnpm build` first): journeys run
// against an API without a worker, so a journey that needs a real sync
// runs one attempt of the job here, as a worker would.
import { createCredentialKeyring } from "../../apps/server/dist/credentials.js";
import { loadConfig } from "../../apps/server/dist/env.js";
import { createJobHandlers } from "../../apps/server/dist/jobs/handlers.js";
import { ConnectorRegistry } from "../../packages/connector-runtime/dist/index.js";
import { createDatabase } from "../../packages/database/dist/index.js";
import { CUSTOM_API_TLS } from "./custom-api-origin.ts";

const silent = {
  child: () => silent,
  trace: () => {},
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
  fatal: () => {},
};

/**
 * Runs one sync (or backfill) of a custom API connection in this process,
 * with the API's database roles and credential key, against the local
 * custom API fixture server. Throws what the job threw.
 */
export async function runCustomApiSync(
  workspaceId: string,
  connectionId: string,
  kind: "connection.sync" | "connection.backfill" = "connection.sync",
): Promise<void> {
  const config = loadConfig({ ...process.env, LOG_LEVEL: "silent" });
  const appDb = createDatabase(config.databaseUrl, { max: 2 });
  const schedulerDb = createDatabase(config.databaseSchedulerUrl, { max: 2 });
  try {
    const handler = createJobHandlers({
      // A custom API connection's connector comes from its pinned version.
      registry: new ConnectorRegistry(),
      credentialKeyring: createCredentialKeyring(
        config.appEncryptionKey,
        config.appEncryptionKeysPrevious,
      ),
      executeOptions: {
        egress: {
          tlsCa: readFileSync(CUSTOM_API_TLS.cert, "utf8"),
          allowPrivateHosts: ["127.0.0.1"],
        },
      },
    })[kind]!;
    await handler({
      job: {
        id: randomUUID(),
        kind,
        workspaceId,
        connectionId,
        attempts: 0,
        payload: { workspace_id: workspaceId, connection_id: connectionId },
      } as never,
      appDb,
      schedulerDb,
      logger: silent as never,
    });
  } finally {
    await appDb.$client.end({ timeout: 5 });
    await schedulerDb.$client.end({ timeout: 5 });
  }
}
