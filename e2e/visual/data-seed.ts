import { expect, type Page } from "@playwright/test";
import postgres from "postgres";

import type { SemanticModelDefinition } from "@netrics/domain";

import { salesEu } from "../fixtures/journey.ts";
import type { Locale } from "../support/labels.ts";
import { ORIGIN } from "../support/origin.ts";
import { ownerUrl } from "../support/owner-db.ts";
import { seedReferenceTable, startWorkspace } from "../support/session.ts";

/**
 * The seeded Data workspace of the rebuilt Data pages' visual states and
 * journeys (plan Task 11): the same names, figures and times relative to
 * one clock in every run, so a page shows the same picture once the test
 * pins the browser's clock to `clock` (`page.clock.setFixedTime`).
 *
 * What it seeds, each part only when asked (`options`), so a state pays
 * for what it shows:
 *
 * - `sources` (default true): four sources. "Website analytics" (demo
 *   connector, healthy), "Railway apps" (Railway, its token rejected:
 *   failing), "Product analytics" (PostHog, setup never finished:
 *   pending, no runs) and one with a name of about 60 characters (demo,
 *   healthy; English or German by `locale`, Review Focus 1).
 * - `runs` (default true, needs sources): 68 sync runs (DATA_RUNS).
 *   60 of them 70 minutes apart, the newest running; Railway's recent
 *   ones failed with the provider's words (one with a 200-character
 *   unbroken message), one transient failure of the website, and two
 *   Railway failures older than 24 hours. Two runs of the long-named
 *   source among the newest. Eight older runs: 8, 12, 20 and 40 days
 *   back, some failed, so each period (24 hours, 7 and 30 days) counts
 *   differently. No run is within 30 minutes of a period's edge.
 * - `data` (default false): one reference table (Sales EU) and one data
 *   model over it.
 *
 * Seeding reaches past the API and row-level security as the database's
 * owner, through the one resolver of the e2e helpers (owner-db.ts): no
 * default database, ever (#1094).
 */

export type SeedRange = "24h" | "7d" | "30d";

export type RunCounts = {
  runs: number;
  succeeded: number;
  failed: number;
  running: number;
  /** Sources with a failed run (the page's "Sources failing"). */
  failingSources: number;
};

export type DataSeedOptions = {
  /** The account's language (default English). */
  locale?: Locale;
  sources?: boolean;
  runs?: boolean;
  data?: boolean;
};

export type DataWorkspace = {
  workspaceId: string;
  /** Null without `sources`. */
  connectionIds: {
    healthy: string;
    failing: string;
    pending: string;
    long: string;
  } | null;
  /** The source names, as the pages show them. */
  names: { healthy: string; failing: string; pending: string; long: string };
  /** The time the seed is relative to: pin the page's clock to it. */
  clock: Date;
  /** What the runs add up to (all zero without `runs`). */
  runs: {
    total: number;
    failed: number;
    byRange: Record<SeedRange, RunCounts>;
    /** Per source, per period (the source filter's figures). */
    bySource: Record<
      "healthy" | "failing" | "pending" | "long",
      Record<SeedRange, RunCounts>
    >;
  };
  /** Null without `data`. */
  referenceTableId: string | null;
  modelId: string | null;
};

const LONG_NAMES: Record<Locale, string> = {
  en: "Quarterly revenue and refunds across every European storefront",
  de: "Quartalsumsätze und Rückerstattungen aller europäischen Onlineshops",
};

export function dataNames(locale: Locale = "en"): DataWorkspace["names"] {
  return {
    healthy: "Website analytics",
    failing: "Railway apps",
    pending: "Product analytics",
    long: LONG_NAMES[locale],
  };
}

/** Sample text, not a message: a provider's error without a space. */
export const UNBROKEN_ERROR =
  `upstream_response_${"invalid_json_payload_at_offset_".repeat(7)}`.slice(
    0,
    200,
  );

const MINUTE = 1;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MINUTES_APART = 70;
const RANGE_MINUTES: Record<SeedRange, number> = {
  "24h": DAY,
  "7d": 7 * DAY,
  "30d": 30 * DAY,
};

type Source = "healthy" | "failing" | "long";

export type SeedRun = {
  source: Source;
  status: "running" | "succeeded" | "failed";
  mode: "incremental" | "backfill";
  /** Minutes before the clock. */
  startedAgo: number;
  seconds: number;
  rows: number;
  errorClass: "auth" | "transient" | null;
  errorMessage: string | null;
};

const REJECTED = "The provider rejected the token (401).";
const TIMEOUT = "The provider did not answer in time.";

/** Regular run i (0 the newest), the same in every seed. */
function regular(i: number): SeedRun {
  const source: Source = i === 0 || i % 2 === 0 ? "healthy" : "failing";
  const failing = source === "failing" && (i < 20 || i === 33 || i === 45);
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
        : REJECTED
      : transient
        ? TIMEOUT
        : null,
  };
}

const run = (
  source: Source,
  status: SeedRun["status"],
  startedAgo: number,
  errorClass: SeedRun["errorClass"] = null,
): SeedRun => ({
  source,
  status,
  mode: "incremental",
  startedAgo,
  seconds: 42,
  rows: status === "succeeded" ? 318 : 0,
  errorClass,
  errorMessage: errorClass === "auth" ? REJECTED : errorClass ? TIMEOUT : null,
});

export const DATA_RUNS: readonly SeedRun[] = [
  ...Array.from({ length: 60 }, (_, i) => regular(i)),
  // The long-named source, among the newest (between runs 0, 1 and 2).
  run("long", "succeeded", 38),
  run("long", "succeeded", 108),
  // Older than 7 days, inside 30.
  run("failing", "failed", 8 * DAY, "auth"),
  run("healthy", "succeeded", 12 * DAY),
  run("healthy", "failed", 20 * DAY, "transient"),
  run("long", "succeeded", 25 * DAY),
  // Older than 30 days.
  run("failing", "failed", 40 * DAY, "auth"),
  run("healthy", "succeeded", 45 * DAY),
];

function counts(runs: readonly SeedRun[]): RunCounts {
  const of = (status: SeedRun["status"]) =>
    runs.filter((r) => r.status === status).length;
  return {
    runs: runs.length,
    succeeded: of("succeeded"),
    failed: of("failed"),
    running: of("running"),
    failingSources: new Set(
      runs.filter((r) => r.status === "failed").map((r) => r.source),
    ).size,
  };
}

function byRange(runs: readonly SeedRun[]): Record<SeedRange, RunCounts> {
  const within = (range: SeedRange) =>
    counts(runs.filter((r) => r.startedAgo < RANGE_MINUTES[range]));
  return { "24h": within("24h"), "7d": within("7d"), "30d": within("30d") };
}

const NO_RUNS = byRange([]);

function summary(runs: readonly SeedRun[]): DataWorkspace["runs"] {
  const of = (source: Source | "pending") =>
    byRange(runs.filter((r) => r.source === source));
  return {
    total: runs.length,
    failed: runs.filter((r) => r.status === "failed").length,
    byRange: byRange(runs),
    bySource: {
      healthy: of("healthy"),
      failing: of("failing"),
      pending: of("pending"),
      long: of("long"),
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
 * `options.locale`, English by default), seeded as described above.
 */
export async function seedDataWorkspace(
  page: Page,
  options: DataSeedOptions = {},
): Promise<DataWorkspace> {
  const locale = options.locale ?? "en";
  const withSources = options.sources ?? true;
  const withRuns = withSources && (options.runs ?? true);
  // Resolved first: a run without its own database fails before signing up.
  const url = ownerUrl();
  const { workspaceId } = await startWorkspace(page, locale);
  // A whole minute, so "3 minutes ago" never rounds differently.
  const clock = new Date(Math.floor(Date.now() / 60_000) * 60_000);
  const ago = (minutes: number) => new Date(clock.getTime() - minutes * 60_000);
  const names = dataNames(locale);

  let connectionIds: DataWorkspace["connectionIds"] = null;
  if (withSources) {
    const sql = postgres(url, { max: 1, onnotice: () => {} });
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
      const ids = {
        healthy: await connection("demo", names.healthy, false),
        failing: await connection("railway", names.failing, false),
        pending: await connection("posthog", names.pending, true),
        long: await connection("demo", names.long, false),
      };
      connectionIds = ids;
      // Never due: no scheduler run changes the picture.
      await sql`
        insert into connection_state
          (connection_id, workspace_id, last_success_at, next_due_at,
           auth_state, consecutive_failures)
        values
          (${ids.healthy}, ${workspaceId}, ${ago(3 + MINUTES_APART * 2)},
           now() + interval '10 years', 'ok', 0),
          (${ids.failing}, ${workspaceId}, ${ago(3 + MINUTES_APART * 21)},
           now() + interval '10 years', 'auth_failed', 10),
          (${ids.long}, ${workspaceId}, ${ago(38)},
           now() + interval '10 years', 'ok', 0)`;
      if (withRuns)
        await sql`
          insert into sync_runs ${sql(
            DATA_RUNS.map((r) => ({
              workspace_id: workspaceId,
              connection_id: ids[r.source],
              mode: r.mode,
              requested_from: ago(r.startedAgo + DAY),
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
  }

  let referenceTableId: string | null = null;
  let modelId: string | null = null;
  if (options.data) {
    referenceTableId = await seedReferenceTable(page, workspaceId, salesEu);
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
    modelId = model.model.id;
  }

  return {
    workspaceId,
    connectionIds,
    names,
    clock,
    runs: withRuns
      ? summary(DATA_RUNS)
      : {
          total: 0,
          failed: 0,
          byRange: NO_RUNS,
          bySource: {
            healthy: NO_RUNS,
            failing: NO_RUNS,
            pending: NO_RUNS,
            long: NO_RUNS,
          },
        },
    referenceTableId,
    modelId,
  };
}
