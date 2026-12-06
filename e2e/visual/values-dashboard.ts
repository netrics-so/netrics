import { expect, type Page } from "@playwright/test";
import type { SemanticModelDefinition } from "@netrics/domain";

import postgres from "postgres";

import { createModel } from "../support/api.ts";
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
