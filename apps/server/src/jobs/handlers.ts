import type { Database, Job } from "@netrics/database";
import type { ConnectorRegistry } from "@netrics/connector-runtime";
import type { Logger } from "pino";

import type { ExecuteOptions } from "@netrics/connector-runtime";

import type { CredentialKeyring } from "../credentials.js";
import type { SignedKeyProviders } from "../signed-keys/registry.js";
import type { OAuthTokenService } from "../oauth/tokens.js";

import type { ImageQuota } from "@netrics/database";
import type { DataPolicy } from "@netrics/domain";

import {
  createDraftExpiredHandler,
  DRAFT_EXPIRED_JOB,
} from "../custom-api/draft-cleanup.js";
import { createSyncJobHandlers } from "../sync/engine.js";
import {
  createWorkspacePurgeHandler,
  WORKSPACE_PURGE_JOB,
  type PurgeConnection,
} from "../workspaces/purge.js";

export interface JobHandlerContext {
  /** The claimed job (status running, locked to this worker). */
  job: Job;
  /**
   * App-role handle. Tenant work opens its own short transactions with
   * withWorkspace(appDb, { workspaceId: job.workspaceId }) so RLS applies;
   * no transaction may span external I/O (connector calls).
   */
  appDb: Database;
  /** Scheduler-role handle (claim/complete/fail/heartbeat). */
  schedulerDb: Database;
  logger: Logger;
}

/**
 * A job handler. Handlers must be idempotent: the queue is at-least-once
 * (ADR 0006), so a crashed attempt may be replayed from the top. Throw to
 * fail the job retryably; throw NonRetryableJobError to dead-letter
 * immediately; throw TerminalJobError to end the job as 'failed' without
 * retries or dead-lettering.
 */
export type JobHandler = (ctx: JobHandlerContext) => Promise<void>;

/**
 * Throw from a handler for permanent (contract-class) failures: the job goes
 * straight to dead without consuming retries.
 */
export class NonRetryableJobError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "NonRetryableJobError";
  }
}

/** Expected scheduling handoff after durable progress, not a failed attempt. */
export class ContinueJobError extends Error {
  constructor(readonly continuation?: Record<string, unknown>) {
    super("Continue from the committed checkpoint");
    this.name = "ContinueJobError";
  }
}

/**
 * Expected wait, not a failed attempt (#781): the job runs again at `runAt`
 * without consuming a retry, e.g. when the provider's request limit is used
 * up until then. A continuation is stored like ContinueJobError's.
 */
export class DeferJobError extends Error {
  constructor(
    readonly runAt: Date,
    message: string,
    readonly continuation?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "DeferJobError";
  }
}

/**
 * Throw from a handler for terminal domain failures that must neither retry
 * nor pollute the dead-letter queue (e.g. rejected credentials: only a user
 * action can repair them, and sync_runs/connection_state already carry the
 * actionable detail). The job ends in status 'failed'.
 */
export class TerminalJobError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "TerminalJobError";
  }
}

/** Test/health handler: claims and completes without touching tenant data. */
const noopHandler: JobHandler = async () => {};

export interface JobHandlerDeps {
  dataPolicy?: DataPolicy;
  /** The reviewed connector bundle of this deployment. */
  registry: ConnectorRegistry;
  /** Instance keyring for decrypting connection credentials. */
  credentialKeyring: CredentialKeyring;
  /** Clock for sync windows; tests pin it. */
  now?: () => Date;
  /** Access tokens for OAuth connections (ADR 0012). */
  oauthTokens?: OAuthTokenService;
  /** Default: the signed-key providers of this server (ADR 0014). */
  signedKeys?: SignedKeyProviders;
  /** Tests only: options for every connector call (e.g. local egress). */
  executeOptions?: ExecuteOptions;
  /** Self-host private hosts of the custom-api connector only. */
  customApiPrivateHosts?: readonly string[];
  /** Self-host private hosts of bundled connectors' configured hosts. */
  connectorPrivateHosts?: readonly string[];
  /** The workspace image quota icons count against (#226). */
  imageQuota?: ImageQuota;
  /** The workspace quota of custom API item images (#809). */
  customApiImageQuota?: ImageQuota;
  /** NETRICS_CUSTOM_API_MIN_REFRESH_MINUTES (#962); default 15. */
  customApiMinRefreshMinutes?: number;
  /**
   * Removes a connection of a deleted workspace like "Delete connection"
   * (#839); with it the worker handles `workspace.purge`.
   */
  purgeConnection?: PurgeConnection;
}

/**
 * Built-in job handlers by job kind. Without deps only the noop handler is
 * registered (unit tests); with deps the connection sync engine handles
 * "connection.sync" (incremental) and "connection.backfill". Unknown kinds
 * are dead-lettered as contract errors by the worker.
 */
export function createJobHandlers(
  deps?: JobHandlerDeps,
): Record<string, JobHandler> {
  const handlers: Record<string, JobHandler> = {
    "netrics.noop": noopHandler,
  };
  if (deps) {
    Object.assign(handlers, createSyncJobHandlers(deps));
    handlers[DRAFT_EXPIRED_JOB] = createDraftExpiredHandler({
      ...(deps.oauthTokens ? { oauthTokens: deps.oauthTokens } : {}),
      ...(deps.now ? { now: deps.now } : {}),
    });
    if (deps.purgeConnection) {
      handlers[WORKSPACE_PURGE_JOB] = createWorkspacePurgeHandler({
        purgeConnection: deps.purgeConnection,
      });
    }
  }
  return handlers;
}
