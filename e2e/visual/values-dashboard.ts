import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, type Page } from "@playwright/test";
import type { SemanticModelDefinition, WidgetType } from "@netrics/domain";

import postgres from "postgres";

import { createModel } from "../support/api.ts";
import {
  createCredentialKeyring,
  encryptCredentials,
} from "../../apps/server/src/credentials.ts";
import { ORIGIN } from "../support/origin.ts";
import { seedReferenceTable } from "../support/session.ts";
import { ownerUrl } from "../support/store-template.ts";

/*
 * A dashboard with values in every widget kind the e2e helpers can seed
 * without a connector (#1041 review): reference tables stored through the
 * API, models over them, published, and one slide of measure widgets
 * (value, line, bar, table), a rows widget, a state widget and a text
 * widget. The data is fixed; its dates lie before the paused browser clock
 * of tv-safety.visual.spec.ts (2026-11-16), so "changed 3 days ago" and
 * the like read the same in every run.
 */

/** When the tables count as uploaded: an hour before the paused clock. */
const UPLOADED_AT = "2026-11-16T09:00:00.000Z";

const APPS = ["Atlas", "Beacon"] as const;
const STORES = ["App Store", "Google Play"] as const;
/** 2 to 15 November 2026. */
const DAYS = Array.from(
  { length: 14 },
  (_, index) => `2026-11-${String(index + 2).padStart(2, "0")}`,
);

/** Installs per day, app and store: a fixed, gently rising series. */
function installs(day: number, app: number, store: number): number {
  return 40 + day * 6 + app * 25 + store * 12 + ((day * 7 + app * 3) % 9);
}

const SERVICES: [service: string, state: string, changedAt: string][] = [
  ["Checkout", "up", "2026-11-13T09:00:00.000Z"],
  ["Search", "degraded", "2026-11-15T22:10:00.000Z"],
  ["Sync", "down", "2026-11-16T07:45:00.000Z"],
  ["Website", "up", "2026-11-02T12:00:00.000Z"],
];

async function publish(page: Page, workspaceId: string, modelId: string) {
  const published = await page.request.post(
    `/v1/workspaces/${workspaceId}/data/models/${modelId}/publish`,
    { headers: { origin: ORIGIN }, data: { version: 1 } },
  );
  expect(published.status(), await published.text()).toBe(200);
}

async function installsModel(page: Page, workspaceId: string) {
  const datasetId = await seedReferenceTable(page, workspaceId, {
    name: "Daily installs",
    key: "daily_installs",
    keyFields: ["id"],
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "day", name: "Day", type: "date", nullable: false },
      { id: "app", name: "App", type: "string", nullable: false },
      { id: "store", name: "Store", type: "string", nullable: false },
      { id: "installs", name: "Installs", type: "integer", nullable: false },
    ],
    rows: DAYS.flatMap((day, d) =>
      APPS.flatMap((app, a) =>
        STORES.map((store, s) => ({
          id: `${day}-${a}-${s}`,
          day,
          app,
          store,
          installs: installs(d, a, s),
        })),
      ),
    ),
  });
  const definition: SemanticModelDefinition = {
    version: 1,
    datasets: [datasetId],
    relationships: [],
    dimensions: [
      {
        id: "day",
        name: "Day",
        datasetId,
        fieldId: "day",
        timeAlignment: "reporting_date",
      },
      { id: "app", name: "App", datasetId, fieldId: "app" },
      { id: "store", name: "Store", datasetId, fieldId: "store" },
    ],
    measures: [
      {
        id: "installs",
        name: "Installs",
        kind: "aggregate",
        datasetId,
        aggregate: {
          id: "installs",
          name: "Installs",
          op: "sum",
          fieldId: "installs",
        },
      },
    ],
  };
  const modelId = await createModel(page, workspaceId, {
    name: "Installs",
    definition,
  });
  await publish(page, workspaceId, modelId);
  return modelId;
}

async function servicesModel(page: Page, workspaceId: string) {
  const datasetId = await seedReferenceTable(page, workspaceId, {
    name: "Services",
    key: "services",
    keyFields: ["id"],
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "service", name: "Service", type: "string", nullable: false },
      { id: "state", name: "State", type: "string", nullable: false },
      { id: "changed_at", name: "Changed", type: "timestamp", nullable: true },
    ],
    rows: SERVICES.map(([service, state, changed_at], index) => ({
      id: `s${index}`,
      service,
      state,
      changed_at,
    })),
  });
  const definition: SemanticModelDefinition = {
    version: 1,
    datasets: [datasetId],
    relationships: [],
    dimensions: [
      { id: "service", name: "Service", datasetId, fieldId: "service" },
      { id: "state", name: "State", datasetId, fieldId: "state" },
      {
        id: "changed_at",
        name: "Changed",
        datasetId,
        fieldId: "changed_at",
        timeAlignment: "instant",
      },
    ],
    measures: [
      {
        id: "services",
        name: "Services",
        kind: "aggregate",
        datasetId,
        aggregate: { id: "services", name: "Services", op: "count" },
      },
    ],
  };
  const modelId = await createModel(page, workspaceId, {
    name: "Services",
    definition,
  });
  await publish(page, workspaceId, modelId);
  return { modelId, datasetId };
}

/** The values dashboard in a fresh workspace; answers its id. */
export async function seedValuesDashboard(
  page: Page,
  workspaceId: string,
  name: string,
): Promise<string> {
  const installsId = await installsModel(page, workspaceId);
  const services = await servicesModel(page, workspaceId);
  // The tables' upload time is the widgets' "Oldest source refresh": the
  // hour before the paused clock instead of now.
  const db = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await db`update data_generations set created_at = ${UPLOADED_AT}
      where workspace_id = ${workspaceId}`;
  } finally {
    await db.end({ timeout: 5 });
  }
  const measure = (
    place: { x: number; y: number; w: number; h: number },
    title: string,
    groupBy: string[],
    options: Record<string, unknown>,
    grain?: Record<string, string>,
  ) => ({
    type: "measure",
    ...place,
    title,
    binding: {
      modelId: installsId,
      measureIds: ["installs"],
      groupBy,
      ...(grain ? { groupByGrain: grain } : {}),
      exclusions: [],
    },
    options,
  });
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name,
        slides: [
          {
            name: "Overview",
            widgets: [
              measure({ x: 0, y: 0, w: 4, h: 3 }, "Installs", [], {
                view: "value",
              }),
              measure(
                { x: 4, y: 0, w: 8, h: 3 },
                "Installs per day",
                ["day"],
                { view: "line" },
                { day: "day" },
              ),
              measure({ x: 0, y: 3, w: 4, h: 3 }, "By store", ["store"], {
                view: "bar",
              }),
              measure({ x: 4, y: 3, w: 4, h: 3 }, "By app", ["app"], {
                view: "table",
                limit: 10,
                order: { measureId: "installs", direction: "desc" },
              }),
              {
                type: "rows",
                x: 8,
                y: 3,
                w: 4,
                h: 3,
                title: "Services",
                binding: {
                  source: { table: { ref: services.datasetId } },
                  columns: [{ id: "service" }, { id: "state" }],
                  sort: { columnId: "service", direction: "asc" },
                  limit: 10,
                  exclusions: [],
                },
              },
              {
                type: "state",
                x: 0,
                y: 6,
                w: 8,
                h: 2,
                title: "Service health",
                binding: {
                  modelId: services.modelId,
                  nameDimensionId: "service",
                  stateDimensionId: "state",
                  changedAtDimensionId: "changed_at",
                  exclusions: [],
                },
                options: {},
              },
              {
                type: "text",
                x: 8,
                y: 6,
                w: 4,
                h: 2,
                title: null,
                text: "Weekly review on Monday",
                options: { size: "body", align: "start" },
              },
            ],
          },
        ],
      },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  return ((await created.json()) as { dashboard: { id: string } }).dashboard.id;
}

/** The widget types of `valuesDashboard`, in the order of its slide. */
const VALUES_WIDGET_TYPES = [
  "measure",
  "rows",
  "state",
  "text",
] as const satisfies readonly WidgetType[];

/** The widget types of `widgetsDashboard`. */
const WIDGETS_WIDGET_TYPES = [
  "items",
  "review",
  "gauge",
  "image",
  "clock",
  "countdown",
  "metric",
  "line",
  "bar",
  "table",
  "compare",
  "status",
] as const satisfies readonly WidgetType[];

/**
 * The widget types the two seeded dashboards show together: the safety
 * net's spec checks that this is every type the server accepts.
 */
export const SEEDED_WIDGET_TYPES: readonly WidgetType[] = [
  ...VALUES_WIDGET_TYPES,
  ...WIDGETS_WIDGET_TYPES,
];

/** The viewport (and so the screen format) of the widgets dashboard. */
export const WIDGETS_SCREEN = { width: 2520, height: 1080 } as const;

/** The development value of APP_ENCRYPTION_KEY (apps/server/src/env.ts). */
const DEV_APP_ENCRYPTION_KEY = "bmV0cmljcy1kZXYtb25seS1pbnNlY3VyZS1rZXkhITE=";
/** The connections' last sync: a minute before the paused clock. */
const LAST_SYNC = new Date("2026-11-16T09:59:30.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const LOGO = path.join(
  import.meta.dirname,
  "..",
  "..",
  "apps",
  "server",
  "src",
  "images",
  "fixtures",
  "plain.png",
);

/** Two sites of the demo connection, with a fixed share of its visitors. */
const SITES = [
  { id: "site-atlas", name: "Atlas", weight: 3 },
  { id: "site-beacon", name: "Beacon", weight: 2 },
] as const;

/**
 * Daily values of the connection's metrics, `offset` days before today
 * (UTC midnight), so the windows of "last 30 days" and its previous
 * period hold the same values on every day the suite runs: connection
 * widgets read the server's clock, not the browser's paused one.
 */
function visitors(offset: number, weight: number): number {
  return (300 + ((offset * 37) % 90)) * weight;
}
function signups(offset: number, weight: number): number {
  return (1 + ((offset * 5) % 3)) * weight;
}

interface ConnectionSeed {
  demo: string;
  store: string;
  /** The goal gauge widgets show. */
  goalId: string;
}

/**
 * A demo connection with two sites and 70 days of visitors and signups, a
 * store connection with one app and its latest reviews, and a goal on the
 * visitors, as the connection widgets, the review widget and the gauge
 * read them. Rows are written to the database, as the connection pages'
 * journeys do, without a sync.
 */
export async function seedConnections(
  page: Page,
  workspaceId: string,
): Promise<ConnectionSeed> {
  const db = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  const today = Math.floor(Date.now() / DAY_MS) * DAY_MS;
  const day = (offset: number) => new Date(today - offset * DAY_MS);
  try {
    const [demo] = await db<{ id: string }[]>`
      insert into connections (workspace_id, connector_id, name, setup_pending)
      values (${workspaceId}, 'demo', 'Demo sites', false) returning id`;
    const [store] = await db<{ id: string }[]>`
      insert into connections (workspace_id, connector_id, name, setup_pending)
      values (${workspaceId}, 'app-store-connect', 'Store account', false)
      returning id`;
    // A store connection with a reviews key (the widget shows reviews only
    // while one is held; the key is never used here). The server's
    // development key unless the environment sets one.
    const keyring = createCredentialKeyring(
      process.env.APP_ENCRYPTION_KEY ?? DEV_APP_ENCRYPTION_KEY,
    );
    const envelope = encryptCredentials(
      JSON.stringify({
        issuerId: "57246542-96fe-1a63-e053-0824d011072a",
        keyId: "2X9R4HXF34",
        privateKey: "synthetic",
        reviews: { keyId: "CS5UPP0RT1", privateKey: "synthetic" },
      }),
      keyring,
      { workspaceId, connectionId: store!.id },
    );
    await db`
      update connections
      set credentials_encrypted = ${Buffer.from(envelope, "utf8")}
      where id = ${store!.id}`;
    // Synced a minute before the paused clock, never due again: the
    // widgets word "updated" against the browser's clock.
    for (const connection of [demo!, store!]) {
      await db`
        insert into connection_state (connection_id, workspace_id,
          backfilled_datasets, last_success_at, poll_interval_seconds,
          next_due_at)
        values (${connection.id}, ${workspaceId}, '{}'::jsonb,
          ${LAST_SYNC}, 31536000, now() + interval '10 years')`;
    }
    for (const site of SITES) {
      await db`
        insert into connection_resources (connection_id, workspace_id,
          resource_id, name, kind)
        values (${demo!.id}, ${workspaceId}, ${site.id}, ${site.name}, 'site')`;
      for (let offset = 0; offset <= 70; offset += 1) {
        for (const [key, value] of [
          ["demo.visitors", visitors(offset, site.weight)],
          ["demo.signups", signups(offset, site.weight)],
        ] as const) {
          await db`
            insert into observations
              (workspace_id, connection_id, metric_definition_id, dimensions,
               source_timestamp, value)
            select ${workspaceId}, ${demo!.id}, m.id,
              ${db.json({ resource: site.id })}, ${day(offset)}, ${value}
            from metric_definitions m
            where m.connector_id = 'demo' and m.key = ${key}`;
        }
      }
    }
    await db`
      insert into connection_resources (connection_id, workspace_id,
        resource_id, name, kind)
      values (${store!.id}, ${workspaceId}, '1234567890', 'Atlas', 'app')`;
    const reviews: [string, number, string, string, string][] = [
      [
        "review-newest",
        5,
        "Calm and clear",
        "The wall shows what matters and nothing else.",
        "2026-11-12T09:30:00Z",
      ],
      [
        "review-older",
        4,
        "Nearly there",
        "Setup took a minute.",
        "2026-11-03T18:00:00Z",
      ],
    ];
    for (const [id, rating, title, body, createdAt] of reviews) {
      await db`
        insert into app_reviews (connection_id, workspace_id,
          provider_review_id, resource_id, rating, title, body, author,
          territory, created_at)
        values (${store!.id}, ${workspaceId}, ${id}, '1234567890', ${rating},
          ${title}, ${body}, 'Sam', 'DE', ${createdAt})`;
    }
    const goal = await page.request.post(
      `/v1/workspaces/${workspaceId}/goals`,
      {
        headers: { origin: ORIGIN },
        data: {
          name: "Visitors this month",
          connectionId: demo!.id,
          metricKey: "demo.visitors",
          aggregation: "last",
          period: "this_month",
          target: 3_000,
        },
      },
    );
    expect(goal.status(), await goal.text()).toBe(200);
    // Today's value is the goal's: it is the same on every day of a month.
    return {
      demo: demo!.id,
      store: store!.id,
      goalId: ((await goal.json()) as { goal: { id: string } }).goal.id,
    };
  } finally {
    await db.end({ timeout: 5 });
  }
}

/** A table of five photos and a published model over it, for the items. */
async function photosModel(page: Page, workspaceId: string) {
  const titles = ["Alpha", "Bravo", "Charlie", "Delta", "Echo"];
  const datasetId = await seedReferenceTable(page, workspaceId, {
    name: "Photos",
    key: "photos",
    keyFields: ["id"],
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "taken_at", name: "Taken", type: "timestamp", nullable: false },
      { id: "title", name: "Title", type: "string", nullable: false },
      {
        id: "photo",
        name: "Photo",
        type: "string",
        nullable: true,
        role: "image",
      },
    ],
    rows: titles.map((title, index) => ({
      id: `p${index}`,
      taken_at: `2026-11-0${index + 1}T08:00:00.000Z`,
      title,
      photo: `https://img.example/${index}.png`,
    })),
  });
  const definition: SemanticModelDefinition = {
    version: 1,
    datasets: [datasetId],
    relationships: [],
    dimensions: [
      {
        id: "taken_at",
        name: "Taken",
        datasetId,
        fieldId: "taken_at",
        timeAlignment: "instant",
      },
      { id: "title", name: "Title", datasetId, fieldId: "title" },
      { id: "photo", name: "Photo", datasetId, fieldId: "photo" },
    ],
    measures: [
      {
        id: "photos",
        name: "Photos",
        kind: "aggregate",
        datasetId,
        aggregate: { id: "photos", name: "Photos", op: "count" },
      },
    ],
  };
  const modelId = await createModel(page, workspaceId, {
    name: "Photos",
    definition,
  });
  await publish(page, workspaceId, modelId);
  return modelId;
}

/**
 * The widgets dashboard in a fresh workspace: every widget type that
 * `valuesDashboard` does not show, one slide in the 21x9 format (a 16 × 8
 * grid; all twelve do not fit the 12 × 8 grid of 16x9 at their minimum
 * sizes), so the spec opens it on a WIDGETS_SCREEN screen. Answers its id.
 *
 * Data comes from the demo connection, a store connection (reviews), a
 * goal, the logo fixture of the server's image tests and a table of
 * photos, all written to the database or the API, never fetched from a
 * network. The items show placeholder tiles: their images need a custom
 * API sync, as the items journey says.
 */
export async function widgetsDashboard(
  page: Page,
  workspaceId: string,
  name: string,
): Promise<string> {
  const connections = await seedConnections(page, workspaceId);
  const photosId = await photosModel(page, workspaceId);
  const uploaded = await page.request.post(
    `/v1/workspaces/${workspaceId}/images`,
    {
      headers: {
        origin: ORIGIN,
        "content-type": "image/png",
        "x-netrics-image-name": "Logo",
      },
      data: readFileSync(LOGO),
    },
  );
  expect(uploaded.status(), await uploaded.text()).toBe(200);
  const imageId = ((await uploaded.json()) as { image: { id: string } }).image
    .id;
  const bound = (type: string, metricKey: string, extra = {}) => ({
    type,
    connectionId: connections.demo,
    metricKey,
    period: "last_30_days",
    ...extra,
  });
  const widgets = [
    {
      ...bound("line", "demo.visitors", { aggregation: "avg" }),
      x: 0,
      y: 0,
      w: 4,
      h: 3,
      options: { showPrevious: true, showAxis: false },
    },
    {
      ...bound("bar", "demo.signups"),
      x: 4,
      y: 0,
      w: 4,
      h: 3,
      options: { groupBy: "resource", limit: 5 },
    },
    {
      ...bound("compare", "demo.signups", {
        denominator: {
          connectionId: connections.demo,
          metricKey: "demo.visitors",
        },
      }),
      x: 8,
      y: 0,
      w: 4,
      h: 3,
      options: { format: "percent", ratioLabel: "conversion" },
    },
    {
      type: "review",
      x: 12,
      y: 0,
      w: 4,
      h: 3,
      connectionId: connections.store,
      options: {},
    },
    {
      ...bound("table", "demo.visitors"),
      x: 0,
      y: 3,
      w: 4,
      h: 5,
      options: { groupBy: "resource", limit: 5 },
    },
    { type: "status", x: 4, y: 3, w: 3, h: 3, options: { showAge: false } },
    {
      type: "gauge",
      x: 7,
      y: 3,
      w: 3,
      h: 3,
      goalId: connections.goalId,
      options: { showTimeLeft: false },
    },
    {
      type: "items",
      x: 10,
      y: 3,
      w: 3,
      h: 3,
      binding: {
        modelId: photosId,
        imageDimensionId: "photo",
        titleDimensionId: "title",
        timeDimensionId: "taken_at",
        exclusions: [],
      },
      options: { layout: "grid", count: 4 },
    },
    {
      ...bound("metric", "demo.signups"),
      x: 13,
      y: 3,
      w: 3,
      h: 2,
      options: {},
    },
    {
      type: "countdown",
      x: 13,
      y: 5,
      w: 3,
      h: 2,
      title: "Launch",
      options: { target: "2026-11-20T08:00", timeZone: "UTC" },
    },
    {
      type: "clock",
      x: 4,
      y: 6,
      w: 3,
      h: 2,
      options: { timeZone: "UTC", showDate: false },
    },
    {
      type: "image",
      x: 7,
      y: 6,
      w: 3,
      h: 2,
      imageId,
      options: { fit: "contain" },
    },
  ];
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name,
        primaryFormat: "21x9",
        slides: [{ name: "Widgets", widgets }],
      },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  return ((await created.json()) as { dashboard: { id: string } }).dashboard.id;
}
