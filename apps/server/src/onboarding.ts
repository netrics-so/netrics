import type { DataPolicy } from "@netrics/domain";
import type { FastifyBaseLogger } from "fastify";

import type { DashboardTileInput } from "@netrics/contracts";
import type { ConnectorRegistry } from "@netrics/connector-runtime";
import {
  DEMO_CONNECTOR_ID,
  findDemoContent,
  lockDemoContent,
  withWorkspace,
  type Database,
  type Transaction,
} from "@netrics/database";

import { createConnectionService, type Actor } from "./connections/service.js";
import type { CredentialKeyring } from "./credentials.js";
import { createDashboardService } from "./dashboards/service.js";
import type { OAuthProviders } from "./oauth/config.js";

/**
 * Onboarding (#51): a new workspace can start with the demo connection and a
 * dashboard built from it, so the first dashboard is useful before any real
 * source is connected. Uses the same services as the UI, so every rule
 * (credential check, tile validation, audit) applies unchanged. The demo
 * connection's backfill is queued with it; tiles fill in once the worker
 * has run.
 *
 * One demo per workspace (#1397): the connection and the dashboard are
 * added in one transaction that first takes the workspace's demo lock and
 * looks for a demo connection; with one there, its dashboard is the
 * answer and nothing is added. Two requests at once (two tabs, two
 * members, a repeated workspace create) leave one copy: the second waits
 * for the first's commit, then finds it.
 */

function demoTiles(connectionId: string): DashboardTileInput[] {
  const tile = (
    metricKey: string,
    period: DashboardTileInput["period"],
    title: string,
    aggregation?: DashboardTileInput["aggregation"],
  ): DashboardTileInput => ({
    connectionId,
    metricKey,
    period,
    title,
    ...(aggregation ? { aggregation } : {}),
  });
  return [
    tile("demo.signups", "today", "Signups today"),
    tile("demo.signups", "last_7_days", "Signups, last 7 days"),
    tile("demo.signups", "this_month", "Signups this month"),
    tile("demo.visitors", "today", "Visitors today", "last"),
    tile("demo.visitors", "last_7_days", "Average visitors", "avg"),
    tile("demo.visitors", "last_30_days", "Peak visitors, 30 days", "max"),
  ];
}

export interface OnboardingDeps {
  db: Database;
  registry: ConnectorRegistry;
  credentialKeyring: CredentialKeyring;
  oauthProviders: OAuthProviders;
  logger: FastifyBaseLogger;
  /** The deployment's data policy and clock: product scopes (#777). */
  policy?: DataPolicy;
  now?: () => Date;
}

/** The demo content of a workspace, for one acting member. */
export interface DemoContent {
  /**
   * Adds the demo connection and dashboard unless the workspace has the
   * demo connection already. Returns the demo dashboard's id: the new one,
   * the existing one, or null when it could not be added (or the existing
   * demo has no dashboard left).
   */
  add(actor: Actor): Promise<string | null>;
  /**
   * The existing demo dashboard's id, or null; adds nothing. Waits for a
   * demo being added meanwhile (the lock).
   */
  find(actor: Actor): Promise<string | null>;
}

export function createOnboarding(deps: OnboardingDeps): DemoContent {
  const connections = createConnectionService(deps);
  const dashboards = createDashboardService(deps);
  const logger = deps.logger.child({ module: "onboarding" });

  const underLock = <T>(actor: Actor, run: (tx: Transaction) => Promise<T>) =>
    withWorkspace(
      deps.db,
      { workspaceId: actor.workspaceId, userId: actor.callerId },
      async (tx) => {
        await lockDemoContent(tx, actor.workspaceId);
        return run(tx);
      },
    );

  return {
    find: (actor) =>
      underLock(
        actor,
        async (tx) =>
          (await findDemoContent(tx, actor.workspaceId))?.dashboardId ?? null,
      ),

    add: async (actor) => {
      if (!deps.registry.get(DEMO_CONNECTOR_ID)) {
        return null;
      }
      return underLock(actor, async (tx) => {
        const existing = await findDemoContent(tx, actor.workspaceId);
        if (existing) {
          return existing.dashboardId;
        }
        const connection = await connections.create(
          actor,
          { connectorId: DEMO_CONNECTOR_ID, name: "Demo data", config: {} },
          tx,
        );
        if (!connection.ok) {
          logger.error(
            { workspaceId: actor.workspaceId, error: connection.error },
            "could not add the demo connection",
          );
          return null;
        }
        const dashboard = await dashboards.create(
          actor,
          { name: "Demo dashboard", tiles: demoTiles(connection.value.id) },
          tx,
        );
        if (!dashboard.ok) {
          logger.error(
            { workspaceId: actor.workspaceId, error: dashboard.error },
            "could not add the demo dashboard",
          );
          return null;
        }
        return dashboard.value.id;
      });
    },
  };
}
