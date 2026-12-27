import { hostname } from "node:os";

import pino, { type Logger } from "pino";

import { logSerializers } from "./log-serializers.js";

import { sql } from "drizzle-orm";

import {
  APP_REVIEW_RETENTION,
  claimDueSync,
  createDatabase,
  DEFAULT_RETENTION,
  heartbeat,
  listDueConnections,
  pruneAppReviews,
  pruneHistory,
  pruneDatasetHistoryBatch,
  pruneOAuthAuthorizations,
  prunePendingKeys,
  pruneDraftConnections,
  enqueueWorkspacePurges,
  enqueueExpiredDraftGrants,
  pruneRevokedDevices,
  pruneCustomApiItemImages,
  CUSTOM_API_IMAGE_GRACE_DAYS,
  pruneSecurityRecords,
  pruneIdempotencyKeys,
  IDEMPOTENCY_KEY_RETENTION_HOURS,
  SECURITY_RETENTION,
  type AppReviewRetentionPolicy,
  type Database,
  type RetentionPolicy,
  type SecurityRetentionPolicy,
} from "@netrics/database";

import type { Config } from "./env.js";
import { ecbHttp, type RatesHttp } from "./exchange-rates/ecb.js";
import {
  createExchangeRateJob,
  type ExchangeRateJob,
} from "./exchange-rates/job.js";

/**
 * Advisory lock taken for the duration of each planning tick. It is
 * transaction-scoped, so it cannot outlive or silently lose its connection
 * (a session lock on a pooled connection disappears when the pool recycles
 * it). A second scheduler instance simply skips ticks while one is running;
 * planning itself is idempotent.
 */
export const SCHEDULER_LOCK_NAME = "netrics.scheduler";

export interface SchedulerTickResult {
  /** False when another scheduler instance was mid-tick; nothing was done. */
  ran: boolean;
  /** Due connection_state rows seen. */
  scanned: number;
  /** Newly enqueued connection.sync jobs (dedup suppressed the rest). */
  enqueued: number;
  /** Due rows skipped because the connection's auth failed. */
  skippedAuthFailed: number;
  /** Due rows skipped because an OAuth grant needs reauthorization. */
  skippedNeedsReauthorization: number;
}

/**
 * One planning tick: enqueue a connection.sync job for every due connection
 * and advance its next_due_at by poll_interval_seconds.
 *
 * Deduplication, both enforced in the database:
 * - The idempotency key is `sync:<connection>:<next_due_at>`, i.e. one job
 *   per due slot. A crash between enqueue and next_due_at advancement
 *   re-plans the same slot and dedupes to a no-op.
 * - At most one sync waits per connection (jobs_one_pending_sync), so an
 *   outage of the workers never builds a backlog of identical syncs.
 * next_due_at advances even when the enqueue dedupes. The job and the
 * claim of the row go together (claimDueSync): a row an interval change,
 * a finishing run or a version update changed since the tick read it is
 * left as that wrote it (#962). auth_failed and
 * needs_reauthorization connections are skipped entirely: credential repair
 * and reauthorization (ADR 0012) flow through the API.
 *
 * Runs as netrics_scheduler and reads ONLY connection_state (the scheduler
 * role has no grant on connections; poll_interval_seconds is denormalized
 * onto connection_state at connection-creation time and whenever the
 * connection's sync interval changes, #962).
 */
export async function runSchedulerTick(
  schedulerDb: Database,
  now: Date = new Date(),
): Promise<SchedulerTickResult> {
  return schedulerDb.transaction(async (tx) => {
    const [lock] = await tx.execute<{ acquired: boolean }>(
      sql`select pg_try_advisory_xact_lock(hashtext(${SCHEDULER_LOCK_NAME})) as acquired`,
    );
    if (!lock?.acquired) {
      return {
        ran: false,
        scanned: 0,
        enqueued: 0,
        skippedAuthFailed: 0,
        skippedNeedsReauthorization: 0,
      };
    }
    const due = await listDueConnections(tx, now);
    let enqueued = 0;
    let skippedAuthFailed = 0;
    let skippedNeedsReauthorization = 0;
    for (const connection of due) {
      if (connection.authState === "auth_failed") {
        skippedAuthFailed += 1;
        continue;
      }
      if (connection.authState === "needs_reauthorization") {
        skippedNeedsReauthorization += 1;
        continue;
      }
      // Queued only with the row claimed (#962): a row an interval change,
      // a finishing run or a version update changed since it was read is
      // left to the next tick.
      const id = await claimDueSync(
        tx,
        connection,
        now,
        new Date(now.getTime() + connection.pollIntervalSeconds * 1000),
      );
      if (id === "changed") continue;
      if (id !== null) {
        enqueued += 1;
      }
    }
    return {
      ran: true,
      scanned: due.length,
      enqueued,
      skippedAuthFailed,
      skippedNeedsReauthorization,
    };
  });
}

export interface SchedulerDeps {
  schedulerDb: Database;
  pollMs?: number;
  /** How often to prune finished jobs and sync runs (default: hourly). */
  maintenanceEveryMs?: number;
  retention?: RetentionPolicy;
  /** Retention of audit events, sessions and rate-limit rows (IPs). */
  securityRetention?: SecurityRetentionPolicy;
  /** Retention of App Store review text (ADR 0019 §11). */
  appReviewRetention?: AppReviewRetentionPolicy;
  /**
   * Wall-clock budget of one dataset-history drain (default 10 s). While a
   * drain ends with work left, the next tick drains again instead of waiting
   * for the next maintenance window, so released storage (which the quota
   * no longer counts) is reclaimed at a bounded rate per tick but without a
   * standing backlog.
   */
  datasetPruneBudgetMs?: number;
  /** Clock for security-record and review retention (tests pin it). */
  now?: () => Date;
  schedulerId?: string;
  logger?: Logger;
  /**
   * The ECB rate job (#191); absent with NETRICS_EXCHANGE_RATES=off, and
   * then the scheduler makes no request to the ECB.
   */
  exchangeRates?: ExchangeRateJob;
}

export interface SchedulerHandle {
  schedulerId: string;
  start(): void;
  stop(): Promise<void>;
}

export function createScheduler(deps: SchedulerDeps): SchedulerHandle {
  const logger = deps.logger ?? pino({ level: "silent" });
  const pollMs = deps.pollMs ?? 5000;
  const schedulerId =
    deps.schedulerId ?? `scheduler:${hostname()}:${process.pid}`;
  const { schedulerDb } = deps;

  const maintenanceEveryMs = deps.maintenanceEveryMs ?? 60 * 60 * 1000;
  const now = deps.now ?? (() => new Date());

  let running = false;
  let loopPromise: Promise<void> | null = null;
  let lastMaintenance = 0;

  // History retention (DEFAULT_RETENTION in @netrics/database). Deletes are
  // bounded per call and idempotent, so a second scheduler doing the same is
  // harmless.
  const datasetPruneBudgetMs = deps.datasetPruneBudgetMs ?? 10_000;
  let datasetBacklog = false;

  // Storage accounting excludes released superseded generations and raw
  // pages (datasetWorkspaceBytes), so their deletion must keep up with
  // ingestion: one bounded batch an hour would let them pile up unseen.
  // Each call is one bounded batch; repeat until a batch comes back short or
  // the budget is spent, and resume on the next tick. Prune skips rows a
  // concurrent policy or retention change holds (#517), so a short batch can
  // leave work behind; the call then reports `more` and the next tick drains
  // again.
  async function drainDatasetHistory(): Promise<void> {
    const batch = (deps.retention ?? DEFAULT_RETENTION).batch;
    const deadline = Date.now() + datasetPruneBudgetMs;
    let deleted = 0;
    // A failed call leaves the backlog unknown: drain again next tick.
    datasetBacklog = true;
    for (;;) {
      const result = await pruneDatasetHistoryBatch(schedulerDb, now(), batch);
      deleted += result.deleted;
      if (result.deleted < batch) {
        datasetBacklog = result.more;
        break;
      }
      if (Date.now() >= deadline) break;
    }
    if (deleted > 0) {
      logger.info(
        { datasetRowsDeleted: deleted, backlog: datasetBacklog },
        "pruned dataset history",
      );
    }
  }

  /**
   * Runs one maintenance task. A failure is logged and does not stop the
   * others: a failed drain used to skip the rest of the hour (#517).
   */
  async function runTask(
    task: string,
    work: () => Promise<void>,
  ): Promise<void> {
    try {
      await work();
    } catch (error) {
      logger.error(
        { task, err: error instanceof Error ? error.message : String(error) },
        "maintenance task failed",
      );
    }
  }

  async function maintain(): Promise<void> {
    if (Date.now() - lastMaintenance < maintenanceEveryMs) {
      if (datasetBacklog) {
        await runTask("dataset_history", drainDatasetHistory);
      }
      return;
    }
    lastMaintenance = Date.now();
    await runTask("dataset_history", drainDatasetHistory);
    await runTask("finished_history", async () => {
      const result = await pruneHistory(schedulerDb, deps.retention);
      if (result.jobsDeleted > 0 || result.syncRunsDeleted > 0) {
        logger.info(result, "pruned finished history");
      }
    });
    // OAuth authorizations live 10 minutes and work once (ADR 0012).
    await runTask("oauth_authorizations", async () => {
      const oauthAuthorizationsDeleted = await pruneOAuthAuthorizations(
        schedulerDb,
        (deps.retention ?? DEFAULT_RETENTION).batch,
      );
      if (oauthAuthorizationsDeleted > 0) {
        logger.info(
          { oauthAuthorizationsDeleted },
          "pruned finished oauth authorizations",
        );
      }
    });
    // Generated private keys never used for a connection, 24 hours after
    // they were generated (ADR 0020 §3).
    await runTask("pending_keys", async () => {
      const pendingKeysDeleted = await prunePendingKeys(
        schedulerDb,
        (deps.retention ?? DEFAULT_RETENTION).batch,
      );
      if (pendingKeysDeleted > 0) {
        logger.info(
          { pendingKeysDeleted },
          "pruned expired pending signed keys",
        );
      }
    });
    // Audit events after 12 months; expired sessions, rate-limit counters,
    // pairings and confirmation mail records (emailSendsDeleted) soon after
    // (privacy policy; SECURITY_RETENTION). The line logs every count.
    await runTask("security_records", async () => {
      const security = await pruneSecurityRecords(
        schedulerDb,
        now(),
        deps.securityRetention ?? SECURITY_RETENTION,
      );
      if (Object.values(security).some((count) => count > 0)) {
        logger.info(security, "pruned security records");
      }
    });
    // Idempotency keys of creates (#1363, #1370) after 24 hours
    // (IDEMPOTENCY_KEY_RETENTION_HOURS). Counts only in the log.
    await runTask("idempotency_keys", async () => {
      const idempotencyKeysDeleted = await pruneIdempotencyKeys(
        schedulerDb,
        now(),
        IDEMPOTENCY_KEY_RETENTION_HOURS,
        (deps.retention ?? DEFAULT_RETENTION).batch,
      );
      if (idempotencyKeysDeleted > 0) {
        logger.info({ idempotencyKeysDeleted }, "pruned idempotency keys");
      }
    });
    // Removed screens 90 days after they were revoked, with their pairings
    // (privacy policy; REVOKED_DEVICE_RETENTION_DAYS).
    await runTask("revoked_devices", async () => {
      const devicesDeleted = await pruneRevokedDevices(schedulerDb, now());
      if (devicesDeleted > 0) {
        logger.info({ devicesDeleted }, "pruned revoked devices");
      }
    });
    // Custom API builder drafts 24 hours after they were last touched,
    // with their credentials (#806; DRAFT_CONNECTION_TTL_HOURS).
    await runTask("draft_connections", async () => {
      // Drafts holding an OAuth grant: revoked by a worker job first (#805).
      const draftGrantJobs = await enqueueExpiredDraftGrants(
        schedulerDb,
        now(),
      );
      if (draftGrantJobs > 0) {
        logger.info({ draftGrantJobs }, "queued expired draft grant cleanup");
      }
      const draftsDeleted = await pruneDraftConnections(schedulerDb, now());
      if (draftsDeleted > 0) {
        logger.info({ draftsDeleted }, "pruned draft connections");
      }
    });
    // Deleted workspaces whose purge job is gone before they are (#839):
    // a new job, so a purge always resumes.
    await runTask("workspace_purges", async () => {
      const workspacePurgeJobs = await enqueueWorkspacePurges(schedulerDb);
      if (workspacePurgeJobs > 0) {
        logger.info({ workspacePurgeJobs }, "queued workspace purges");
      }
    });
    // Review text (ADR 0019 §11): per app the newest 50, none older than
    // 90 days (APP_REVIEW_RETENTION). Counts only in the log.
    await runTask("app_reviews", async () => {
      const reviews = await pruneAppReviews(
        schedulerDb,
        now(),
        deps.appReviewRetention ?? APP_REVIEW_RETENTION,
      );
      if (Object.values(reviews).some((count) => count > 0)) {
        logger.info(reviews, "pruned app review text");
      }
    });
    // Custom API item images (#809): lookups no stream's newest items
    // listed for CUSTOM_API_IMAGE_GRACE_DAYS, then the images no lookup
    // refers to. Counts only in the log.
    await runTask("custom_api_images", async () => {
      const customApiImagesDeleted = await pruneCustomApiItemImages(
        schedulerDb,
        now(),
        CUSTOM_API_IMAGE_GRACE_DAYS,
        (deps.retention ?? DEFAULT_RETENTION).batch,
      );
      if (customApiImagesDeleted > 0) {
        logger.info(
          { customApiImagesDeleted },
          "pruned custom API item images",
        );
      }
    });
  }

  async function loop(): Promise<void> {
    while (running) {
      try {
        await heartbeat(schedulerDb, schedulerId, "scheduler");
        const result = await runSchedulerTick(schedulerDb);
        if (result.enqueued > 0) {
          logger.info(result, "scheduler tick");
        }
        await maintain();
        // Starts a fetch in the background when one is due.
        deps.exchangeRates?.tick();
      } catch (error) {
        logger.error(
          { err: error instanceof Error ? error.message : String(error) },
          "scheduler tick failed",
        );
      }
      await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
  }

  return {
    schedulerId,
    start() {
      if (running) {
        return;
      }
      running = true;
      loopPromise = loop();
    },
    async stop() {
      running = false;
      await loopPromise;
      await deps.exchangeRates?.idle();
    },
  };
}

/**
 * The rate job for this configuration: none with
 * NETRICS_EXCHANGE_RATES=off, so the scheduler never contacts the ECB.
 */
export function exchangeRateJobFor(
  config: Pick<Config, "exchangeRates">,
  schedulerDb: Database,
  logger: Logger,
  http: RatesHttp = ecbHttp,
): { exchangeRates?: ExchangeRateJob } {
  return config.exchangeRates
    ? {
        exchangeRates: createExchangeRateJob({ db: schedulerDb, http, logger }),
      }
    : {};
}

/** Process entry for NETRICS_ROLE=scheduler (called from src/index.ts). */
export async function startScheduler(config: Config): Promise<void> {
  const logger = pino({
    serializers: logSerializers,
    level: config.logLevel,
    base: { service: "netrics-server", role: config.role },
  });
  const schedulerDb = createDatabase(config.databaseSchedulerUrl);
  const scheduler = createScheduler({
    schedulerDb,
    pollMs: config.schedulerPollMs,
    logger,
    ...exchangeRateJobFor(config, schedulerDb, logger),
  });
  scheduler.start();
  logger.info(
    {
      schedulerId: scheduler.schedulerId,
      pollMs: config.schedulerPollMs,
      exchangeRates: config.exchangeRates ? "ecb" : "off",
      version: config.version,
      commit: config.commit,
    },
    "scheduler started",
  );
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      void scheduler.stop().then(() => process.exit(0));
    });
  }
}
