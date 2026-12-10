import { expect, type Page } from "@playwright/test";
import postgres from "postgres";

import type { SemanticModelDefinition } from "@netrics/domain";

import { salesEu } from "../fixtures/journey.ts";
import type { Locale } from "../support/labels.ts";
import { ORIGIN } from "../support/origin.ts";
import { seedReferenceTable, startWorkspace } from "../support/session.ts";

/**
 * The seeded Data workspace of the rebuilt Data pages' visual states and
 * journeys (plan Task 11): the same names, figures and times relative to
 * one clock in every run, so a page shows the same picture once the
 * test pins the browser's clock to `clock` (`page.clock.setFixedTime`).
 *
 * - Three sources: "Website analytics" (demo connector, healthy),
 *   "Railway apps" (Railway, its token rejected: failing) and "Product
 *   analytics" (PostHog, setup never finished: pending, no runs).
 * - 60 sync runs of the first two, 70 minutes apart, the newest
 *   running; some failed (Railway's recent ones with the provider's
 *   words, one with a 200-character unbroken message, and one
 *   transient failure of the website). 21 of them started in the 24
 *   hours before `clock`, none near that edge.
 * - One reference table (Sales EU) and one data model over it.
 *
 * Seeding reaches past the API and row-level security as the database's
 * owner: DATABASE_MIGRATION_URL must name the run's own database. There
 * is no fallback, so a run never writes into another database (#1094).
 */

export type DataWorkspace = {
  workspaceId: string;
  connectionIds: { healthy: string; failing: string; pending: string };
  /** The source names, as the pages show them. */
  names: { healthy: string; failing: string; pending: string };
  /** The time the seed is relative to: pin the page's clock to it. */
  clock: Date;
  runs: {
    total: number;
    /** Failed, in all and per source. */
    failed: number;
    failedFailing: number;
    /** In the 24 hours before `clock` (the page's tiles). */
    last24Hours: {
      runs: number;
      succeeded: number;
      failed: number;
      running: number;
      failingSources: number;
    };
  };
  referenceTableId: string;
  modelId: string;
};

export const DATA_NAMES = {
  healthy: "Website analytics",
  failing: "Railway apps",
  pending: "Product analytics",
} as const;

/** Sample text, not a message: a provider's error without a space. */
export const UNBROKEN_ERROR =
  `upstream_response_${"invalid_json_payload_at_offset_".repeat(7)}`.slice(
    0,
    200,
  );

const RUN_COUNT = 60;
const MINUTES_APART = 70;

function seedDatabaseUrl(): string {
  const url = process.env.DATABASE_MIGRATION_URL;
  if (!url)
    throw new Error(
      "seedDataWorkspace writes as the database owner: set DATABASE_MIGRATION_URL (and DATABASE_URL) to this run's own database.",
    );
  return url;
}

type Run = {
  source: "healthy" | "failing";
  status: "running" | "succeeded" | "failed";
  mode: "incremental" | "backfill";
  /** Minutes before the clock. */
  startedAgo: number;
  seconds: number;
  rows: number;
  errorClass: "auth" | "transient" | null;
  errorMessage: string | null;
};

/** Run i (0 the newest), the same in every seed. */
function run(i: number): Run {
  const source = i === 0 || i % 2 === 0 ? "healthy" : "failing";
  const failing = source === "failing" && i < 20;
  const transient = i === 8;
  const status =
    i === 0 ? "running" : failing || transient ? "failed" : "succeeded";
  return {
    source,
    status,
    mode: i % 10 === 9 ? "backfill" : "incremental",
    startedAgo: 3 + i * MINUTES_APART,
    seconds: 4 + ((i * 37) % 170),
    rows: status === "succeeded" ? 12 + ((i * 137) % 900) : 0,
    errorClass: failing ? "auth" : transient ? "transient" : null,
    errorMessage: failing
      ? i === 3
        ? UNBROKEN_ERROR
        : "The provider rejected the token (401)."
      : transient
        ? "The provider did not answer in time."
        : null,
  };
}

export const DATA_RUNS: readonly Run[] = Array.from(
  { length: RUN_COUNT },
  (_, i) => run(i),
);

function summary(runs: readonly Run[]): DataWorkspace["runs"] {
  const recent = runs.filter((r) => r.startedAgo < 24 * 60);
  const count = (list: readonly Run[], status: Run["status"]) =>
    list.filter((r) => r.status === status).length;
  return {
    total: runs.length,
    failed: count(runs, "failed"),
    failedFailing: runs.filter(
      (r) => r.source === "failing" && r.status === "failed",
    ).length,
    last24Hours: {
      runs: recent.length,
      succeeded: count(recent, "succeeded"),
      failed: count(recent, "failed"),
      running: count(recent, "running"),
      failingSources: new Set(
        recent.filter((r) => r.status === "failed").map((r) => r.source),
      ).size,
    },
  };
}

async function post<T>(page: Page, path: string, data: unknown): Promise<T> {
  const response = await page.request.post(path, {
    headers: { origin: ORIGIN },
    data,
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()) as T;
}

/**
 * A new account and workspace signed in on `page` (its language
 * `locale`, English by default), seeded as described above.
 */
export async function seedDataWorkspace(
  page: Page,
  options: { locale?: Locale } = {},
): Promise<DataWorkspace> {
  const url = seedDatabaseUrl();
  const { workspaceId } = await startWorkspace(page, options.locale ?? "en");
  // A whole minute, so "3 minutes ago" never rounds differently.
  const clock = new Date(Math.floor(Date.now() / 60_000) * 60_000);
  const ago = (minutes: number) => new Date(clock.getTime() - minutes * 60_000);

  const sql = postgres(url, { max: 1, onnotice: () => {} });
  let connectionIds: DataWorkspace["connectionIds"];
  try {
    const connection = async (
      connectorId: string,
      name: string,
      setupPending: boolean,
    ) => {
      const [row] = await sql<{ id: string }[]>`
        insert into connections
          (workspace_id, connector_id, name, setup_pending, config,
           credentials_encrypted)
        values (${workspaceId}, ${connectorId}, ${name}, ${setupPending},
          ${sql.json({})}, ${Buffer.from("not-a-real-envelope")})
        returning id`;
      return row!.id;
    };
    connectionIds = {
      healthy: await connection("demo", DATA_NAMES.healthy, false),
      failing: await connection("railway", DATA_NAMES.failing, false),
      pending: await connection("posthog", DATA_NAMES.pending, true),
    };
    // Never due: no scheduler run changes the picture.
    await sql`
      insert into connection_state
        (connection_id, workspace_id, last_success_at, next_due_at,
         auth_state, consecutive_failures)
      values
        (${connectionIds.healthy}, ${workspaceId}, ${ago(3 + MINUTES_APART * 2)},
         now() + interval '10 years', 'ok', 0),
        (${connectionIds.failing}, ${workspaceId}, ${ago(3 + MINUTES_APART * 21)},
         now() + interval '10 years', 'auth_failed', 10)`;
    await sql`
      insert into sync_runs ${sql(
        DATA_RUNS.map((r) => ({
          workspace_id: workspaceId,
          connection_id: connectionIds[r.source],
          mode: r.mode,
          requested_from: ago(r.startedAgo + 24 * 60),
          requested_to: ago(r.startedAgo),
          attempt: 1,
          status: r.status,
          started_at: ago(r.startedAgo),
          finished_at:
            r.status === "running"
              ? null
              : new Date(ago(r.startedAgo).getTime() + r.seconds * 1000),
          error_class: r.errorClass,
          error_message: r.errorMessage,
          observations_written: r.rows,
        })),
      )}`;
  } finally {
    await sql.end({ timeout: 5 });
  }

  const referenceTableId = await seedReferenceTable(page, workspaceId, salesEu);
  const definition: SemanticModelDefinition = {
    version: 1,
    datasets: [referenceTableId],
    relationships: [],
    dimensions: [
      {
        id: "country",
        name: "Country",
        datasetId: referenceTableId,
        fieldId: "country",
      },
    ],
    measures: [
      {
        id: "revenue",
        name: "Revenue",
        kind: "aggregate",
        datasetId: referenceTableId,
        aggregate: {
          id: "revenue",
          name: "Revenue",
          op: "sum",
          fieldId: "revenue",
        },
      },
    ],
  };
  const model = await post<{ model: { id: string } }>(
    page,
    `/v1/workspaces/${workspaceId}/data/models`,
    { name: "Sales overview", definition },
  );

  return {
    workspaceId,
    connectionIds,
    names: { ...DATA_NAMES },
    clock,
    runs: summary(DATA_RUNS),
    referenceTableId,
    modelId: model.model.id,
  };
}
