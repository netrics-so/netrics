import { expect, type Page } from "@playwright/test";
import postgres from "postgres";

import type {
  PreparationGraph,
  SemanticModelDefinition,
} from "@netrics/domain";

import { salesEu } from "../fixtures/journey.ts";
import type { Locale } from "../support/labels.ts";
import { ORIGIN } from "../support/origin.ts";
import { ownerUrl } from "../support/owner-db.ts";
import { seedReferenceTable, startWorkspace } from "../support/session.ts";
import { emptyBuilderState } from "../../apps/web/src/lib/custom-api-builder.ts";
import { definitionDraftInput } from "../../apps/web/src/lib/custom-api-storage.ts";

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
 * - `preparation` (default false, needs data): a draft preparation of
 *   Sales EU, "Clean sales", with four steps: the table, a calculated
 *   column, a filter and a deduplication (the preparation editor, Task 27).
 * - `connected` (default false, needs sources): three more sources for
 *   the Connected list (plan Task 12), so each of its tiles has more
 *   than one: "Search performance" (Search Console, never synced:
 *   setting up), "App Store sales" (App Store Connect, an outage: needs
 *   attention) and one healthy source with a name of exactly 60
 *   characters in English, or a long German one with a 47-letter word
 *   (Review Focus 1). With them the list has 3 healthy sources, 3 that
 *   need attention (the unfinished setup among them, #1191) and 2
 *   setting up (CONNECTED_COUNTS). Their next
 *   syncs are due 25 minutes to 3 hours after the clock, so the list's
 *   Next sync reads as it would (the others stay never due).
 * - `oauthAccount` (default false, needs connected): the Search Console
 *   source gets a fake Google grant (connection_oauth: an account
 *   e-mail, a scope, no access token), so it is an OAuth connection as
 *   the pages see it: Sign-in names the account and offers a different
 *   one, a grant to reconnect shows the reconnect problem (plan Task 16
 *   review, Task 18). Nothing reaches Google: its refresh token is the
 *   same fake envelope as every seeded credential.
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
  preparation?: boolean;
  connected?: boolean;
  oauthAccount?: boolean;
  /** Custom APIs (plan Task 20): in use, unused, archived, a long name. */
  customApis?: boolean;
};

/** The fake Google account of `oauthAccount`. */
export const OAUTH_ACCOUNT_EMAIL = "search-owner@example.test";

/** The Connected list's sources (option `connected`). */
export type ConnectedSources = {
  ids: { setup: string; outage: string; wide: string };
  names: { setup: string; outage: string; wide: string };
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
  /** Null without `connected`. */
  connected: ConnectedSources | null;
  /** Null without `data`. */
  referenceTableId: string | null;
  modelId: string | null;
  /** Null without `preparation`. */
  preparationId: string | null;
  /** Null without `customApis`. */
  customApis: CustomApiSeed | null;
};

/** The custom APIs of option `customApis`. */
export type CustomApiSeed = {
  /** Two versions, two connections (one failing): "In use". */
  shopId: string;
  /** One version, no connection. */
  billingId: string;
  /** Archived, one connection still on it. */
  archivedId: string;
  /** A 60-character name (WIDE_NAMES), unused. */
  wideId: string;
  names: { shop: string; billing: string; archived: string; wide: string };
};

/** A custom API's document for the seed: no request ever runs. */
function customApiDocument(name: string, fields: string[]) {
  return {
    schemaVersion: 1,
    name,
    environments: [
      {
        id: "production",
        name: "Production",
        baseUrl: "https://api.example.test",
      },
    ],
    variables: [],
    auth: { type: "bearer" },
    defaults: { refreshMinutes: 60, timeZone: "UTC" },
    streams: [
      {
        key: "daily",
        name: "Daily stats",
        request: { path: "/stats" },
        pagination: { type: "none" },
        records: "data",
        fields: fields.map((id) => ({
          id,
          name: id[0]!.toUpperCase() + id.slice(1),
          path: id,
          type: id === "date" ? "date" : "integer",
          ...(id === "date" ? { nullable: false } : {}),
        })),
        keyFields: ["date"],
        mode: "upsert",
      },
    ],
  };
}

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

const WIDE_NAMES: Record<Locale, string> = {
  // Exactly 60 characters.
  en: "Marketing site traffic, conversions and campaign attribution",
  de: "Onlineshopkundenzufriedenheitsumfrageergebnisse Europa und Übersee",
};

export function connectedNames(
  locale: Locale = "en",
): ConnectedSources["names"] {
  return {
    setup: "Search performance",
    outage: "App Store sales",
    wide: WIDE_NAMES[locale],
  };
}

/**
 * The Connected list's tiles with `connected`: healthy (Website
 * analytics, the long-named one, the 60-character one), needs attention
 * (Railway apps, App Store sales), setting up (Product analytics, Search
 * performance).
 */
export const CONNECTED_COUNTS = {
  all: 7,
  healthy: 3,
  // Railway (credentials), App Store (outage) and the unfinished setup,
  // which is under Setting up too (#1191).
  attention: 3,
  setup: 2,
} as const;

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

/**
 * The newest error of the outage source (option `connected` with runs):
 * about 300 characters of provider words, which the runs tables show
 * whole at every width (fix round 1 of plan Task 14).
 */
export const OUTAGE_ERROR = (
  "App Store Connect answered 503 Service Unavailable for the sales report " +
  "of every app in this account. The provider says its reporting service " +
  "is under maintenance and asks clients to try again later; no partial " +
  "report was returned, so nothing was written for these days and the " +
  "next try reads the whole window again from the start."
).slice(0, 300);

/** The outage source's runs: four failures in a row after a success. */
export const OUTAGE_RUNS = [
  { startedAgo: 12, error: OUTAGE_ERROR, status: "failed" },
  {
    startedAgo: 12 + MINUTES_APART,
    error: "App Store Connect answered 503.",
    status: "failed",
  },
  {
    startedAgo: 12 + MINUTES_APART * 2,
    error: "App Store Connect answered 503.",
    status: "failed",
  },
  {
    startedAgo: 12 + MINUTES_APART * 3,
    error: "App Store Connect answered 502.",
    status: "failed",
  },
  { startedAgo: 12 + MINUTES_APART * 30, error: null, status: "succeeded" },
] as const;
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

async function post<T>(
  page: Page,
  path: string,
  data: unknown,
  status = 200,
): Promise<T> {
  const response = await page.request.post(path, {
    headers: { origin: ORIGIN },
    data,
  });
  expect(response.status(), await response.text()).toBe(status);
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
  let connected: ConnectedSources | null = null;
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
      if (options.connected) {
        const more = connectedNames(locale);
        const extra = {
          setup: await connection("google-search-console", more.setup, false),
          outage: await connection("app-store-connect", more.outage, false),
          wide: await connection("demo", more.wide, false),
        };
        connected = { ids: extra, names: more };
        // Search performance has never synced (no last success).
        await sql`
          insert into connection_state
            (connection_id, workspace_id, last_success_at, next_due_at,
             auth_state, consecutive_failures, failed_syncs)
          values
            (${extra.setup}, ${workspaceId}, null,
             now() + interval '10 years', 'ok', 0, 0),
            (${extra.outage}, ${workspaceId}, ${ago(3 + MINUTES_APART * 30)},
             now() + interval '10 years', 'outage', 4, 4),
            (${extra.wide}, ${workspaceId}, ${ago(3 + MINUTES_APART * 4)},
             now() + interval '10 years', 'ok', 0, 0)`;
        // The Connected list shows when each syncs next: due within the
        // next hours of the clock (no test runs that long, so the
        // scheduler never takes them meanwhile).
        const due = (minutes: number) =>
          new Date(clock.getTime() + minutes * 60_000);
        for (const [id, minutes] of [
          [ids.healthy, 47],
          [ids.long, 95],
          [extra.setup, 180],
          [extra.outage, 25],
          [extra.wide, 130],
        ] as const)
          await sql`
            update connection_state set next_due_at = ${due(minutes)}
            where connection_id = ${id}`;
      }
      if (options.oauthAccount && connected)
        await sql`
          insert into connection_oauth
            (connection_id, workspace_id, provider, account_sub,
             account_email, granted_scopes)
          values (${connected.ids.setup}, ${workspaceId}, 'google',
            'e2e-google-account', ${OAUTH_ACCOUNT_EMAIL},
            ${["https://www.googleapis.com/auth/webmasters.readonly"]})`;
      if (withRuns && connected)
        await sql`
          insert into sync_runs ${sql(
            OUTAGE_RUNS.map((r) => ({
              workspace_id: workspaceId,
              connection_id: connected!.ids.outage,
              mode: "incremental",
              requested_from: ago(r.startedAgo + DAY),
              requested_to: ago(r.startedAgo),
              attempt: 1,
              status: r.status,
              started_at: ago(r.startedAgo),
              finished_at: new Date(ago(r.startedAgo).getTime() + 40_000),
              error_class: r.error === null ? null : "transient",
              error_message: r.error,
              observations_written: r.status === "succeeded" ? 120 : 0,
            })),
          )}`;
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
  let preparationId: string | null = null;
  if (options.data && options.preparation) {
    const graph: PreparationGraph = {
      version: 1,
      nodes: [
        { id: "source", type: "source", datasetId: referenceTableId! },
        {
          id: "net",
          type: "calculate",
          input: "source",
          fieldId: "net_revenue",
          name: "Net revenue after refunds and store fees",
          expression: {
            kind: "call",
            fn: "multiply",
            args: [
              { kind: "field", fieldId: "revenue" },
              { kind: "literal", type: "decimal", value: "0.7" },
            ],
          },
        },
        {
          id: "positive",
          type: "filter",
          input: "net",
          expression: {
            kind: "call",
            fn: "gt",
            args: [
              { kind: "field", fieldId: "revenue" },
              { kind: "literal", type: "decimal", value: "0" },
            ],
          },
        },
        {
          id: "unique",
          type: "deduplicate",
          input: "positive",
          keys: ["day", "app"],
          keep: "first",
        },
      ],
      outputs: ["unique"],
    };
    const preparation = await post<{ preparation: { id: string } }>(
      page,
      `/v1/workspaces/${workspaceId}/data/preparations`,
      { name: "Clean sales", graph },
    );
    preparationId = preparation.preparation.id;
  }

  let customApis: CustomApiSeed | null = null;
  if (options.customApis) {
    const apiNames = {
      shop: "Shop API",
      billing: "Billing API",
      archived: "Legacy orders API",
      wide: WIDE_NAMES[locale],
    };
    const base = `/v1/workspaces/${workspaceId}/custom-api/definitions`;
    const create = async (name: string) =>
      (
        await post<{ definition: { id: string } }>(
          page,
          base,
          {
            document: customApiDocument(name, ["date", "orders"]),
          },
          201,
        )
      ).definition.id;
    const ids = {
      shopId: await create(apiNames.shop),
      billingId: await create(apiNames.billing),
      archivedId: await create(apiNames.archived),
      wideId: await create(apiNames.wide),
    };
    await post(
      page,
      `${base}/${ids.shopId}/versions`,
      {
        baseVersion: 1,
        document: customApiDocument(apiNames.shop, [
          "date",
          "orders",
          "refunds",
        ]),
      },
      201,
    );
    await post(page, `${base}/${ids.archivedId}/archive`, {});
    // An unfinished one (#1188): the list marks it "Draft".
    const draftId = (
      await post<{ draft: { id: string } }>(
        page,
        `${base}/drafts`,
        // A record the builder reads (#1188 review): Basics and Login done.
        definitionDraftInput(
          {
            ...emptyBuilderState("en", "UTC"),
            name: "Orders feed",
            environments: [
              {
                id: "production",
                name: "Production",
                baseUrl: "https://api.example.test",
              },
            ],
          },
          "request",
        ),
        201,
      )
    ).draft.id;
    const sql = postgres(url, { max: 1, onnotice: () => {} });
    try {
      // Connections pinned to a version (no credential check: owner).
      const connect = async (
        definitionId: string,
        version: number,
        name: string,
        authState: "ok" | "auth_failed",
        lastSuccessMinutes: number,
      ) => {
        const [row] = await sql<{ id: string }[]>`
          insert into connections
            (workspace_id, connector_id, name, setup_pending, config,
             credentials_encrypted, custom_api_definition_version_id,
             custom_api_environment_id)
          select ${workspaceId}, 'custom-api', ${name}, false,
            ${sql.json({})}, ${Buffer.from("not-a-real-envelope")},
            v.id, 'production'
          from custom_api_definition_versions v
          where v.definition_id = ${definitionId} and v.version = ${version}
          returning id`;
        await sql`
          insert into connection_state
            (connection_id, workspace_id, last_success_at, next_due_at,
             auth_state, consecutive_failures)
          values (${row!.id}, ${workspaceId}, ${ago(lastSuccessMinutes)},
            now() + interval '10 years', ${authState},
            ${authState === "ok" ? 0 : 3})`;
      };
      await connect(ids.shopId, 2, "Shop EU", "ok", 3 + MINUTES_APART);
      await connect(ids.shopId, 1, "Shop US", "auth_failed", 3 * DAY);
      await connect(ids.archivedId, 1, "Old orders", "ok", 2 * DAY);
      // Changed at fixed times before the clock.
      for (const [id, minutes] of [
        [ids.shopId, 3 * HOUR],
        [ids.billingId, 2 * DAY],
        [ids.archivedId, 40 * DAY],
        [ids.wideId, 25 * MINUTE],
        [draftId, 4 * DAY],
      ] as const)
        await sql`
          update custom_api_definitions set updated_at = ${ago(minutes)}
          where id = ${id}`;
      await sql`
        update custom_api_definition_versions set created_at = ${ago(5 * DAY)}
        where definition_id = ${ids.shopId} and version = 1`;
      await sql`
        update custom_api_definition_versions set created_at = ${ago(3 * HOUR)}
        where definition_id = ${ids.shopId} and version = 2`;
    } finally {
      await sql.end();
    }
    customApis = { ...ids, names: apiNames };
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
    connected,
    referenceTableId,
    modelId,
    preparationId,
    customApis,
  };
}
