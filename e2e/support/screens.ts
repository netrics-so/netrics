import { expect, type Page } from "@playwright/test";
import postgres from "postgres";

import { ORIGIN } from "./origin.ts";
import { ownerUrl } from "./owner-db.ts";
import { seedReferenceTable } from "./session.ts";

/**
 * Screens for the Screens list's journeys, written straight into the
 * database: pairing through the API is limited per IP (10 in 10 minutes,
 * #1250), and these journeys need many screens many times. One dashboard,
 * "Lobby" (through the API), and:
 *
 * - "Lobby TV": an Apple TV seen a minute ago (online), showing Lobby;
 * - "Lobby entrance": an Apple TV last seen 3 days ago (offline), Lobby;
 * - "Sales iPad": an iPad last opened an hour ago (away), no dashboard;
 * - "Old TV": revoked a day ago (only under the Revoked tile).
 *
 * With `stores` (the screen flyout's journeys), also a dashboard "Stores"
 * with a shared filter "Store" over 250 stores ("Store 001" to "Store
 * 250", a published model of a reference table), and two browser kiosks
 * seen a minute ago that reported their app and screen:
 *
 * - "Store wall": on Stores, its fixed scope "Store 001" (`STORE_SCOPE`);
 * - "Reception kiosk": on Lobby, without a scope.
 */
export const SCREEN_NAMES = {
  online: "Lobby TV",
  offline: "Lobby entrance",
  handheld: "Sales iPad",
  revoked: "Old TV",
} as const;

export const STORE_SCREEN_NAMES = {
  scoped: "Store wall",
  kiosk: "Reception kiosk",
} as const;

/** How many stores the Store filter has: more than two pages of 100. */
export const STORE_COUNT = 250;
export const storeName = (number: number) =>
  `Store ${String(number).padStart(3, "0")}`;
/** The scoped screen's fixed scope. */
export const STORE_SCOPE = {
  store: { kind: "values", values: [storeName(1)] },
} as const;

type Ids = Record<keyof typeof SCREEN_NAMES, string>;
type StoreIds = Record<keyof typeof STORE_SCREEN_NAMES, string>;

export async function seedScreens(
  page: Page,
  workspaceId: string,
): Promise<{ dashboardId: string; ids: Ids }>;
export async function seedScreens(
  page: Page,
  workspaceId: string,
  options: { stores: true },
): Promise<{
  dashboardId: string;
  storesId: string;
  ids: Ids & StoreIds;
}>;
export async function seedScreens(
  page: Page,
  workspaceId: string,
  options: { stores?: boolean } = {},
): Promise<{
  dashboardId: string;
  storesId?: string;
  ids: Ids & Partial<StoreIds>;
}> {
  const send = async <T>(path: string, data: unknown): Promise<T> => {
    const response = await page.request.post(
      `/v1/workspaces/${workspaceId}${path}`,
      { headers: { origin: ORIGIN }, data },
    );
    expect(response.status(), await response.text()).toBe(200);
    return (await response.json()) as T;
  };
  const dashboardId = (
    await send<{ dashboard: { id: string } }>("/dashboards", { name: "Lobby" })
  ).dashboard.id;
  const storesId = options.stores ? await seedStores(page, workspaceId) : null;
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const insert = async (
      name: string,
      platform: "tvos" | "ipados" | "web",
      seenMinutesAgo: number,
      dashboard: string | null,
      extra: {
        revoked?: boolean;
        /** What its last heartbeat reported, a minute ago. */
        reported?: { appVersion: string; width: number; height: number };
        scope?: { dashboardId: string; values: unknown };
      } = {},
    ) => {
      const seen = new Date(Date.now() - seenMinutesAgo * 60_000);
      const reported = extra.reported;
      const [row] = await sql<{ id: string }[]>`
        insert into devices
          (workspace_id, name, platform, dashboard_id, last_seen_at,
           revoked_at, app_version, uptime_seconds, last_heartbeat_at,
           screen, scope)
        values (${workspaceId}, ${name}, ${platform}, ${dashboard}, ${seen},
          ${extra.revoked ? new Date(Date.now() - 24 * 60 * 60_000) : null},
          ${reported?.appVersion ?? null}, ${reported ? 3600 : null},
          ${reported ? seen : null},
          ${
            reported
              ? sql.json({
                  width: reported.width,
                  height: reported.height,
                  scale: 1,
                  format: "16x9",
                  mode: "screen",
                })
              : null
          },
          ${extra.scope ? sql.json(extra.scope as never) : null})
        returning id`;
      return row!.id;
    };
    const ids: Ids & Partial<StoreIds> = {
      online: await insert(SCREEN_NAMES.online, "tvos", 1, dashboardId),
      offline: await insert(
        SCREEN_NAMES.offline,
        "tvos",
        3 * 24 * 60,
        dashboardId,
      ),
      handheld: await insert(SCREEN_NAMES.handheld, "ipados", 60, null),
      revoked: await insert(
        SCREEN_NAMES.revoked,
        "tvos",
        5 * 24 * 60,
        dashboardId,
        { revoked: true },
      ),
    };
    if (storesId) {
      const reported = { appVersion: "web 1.4.2", width: 1920, height: 1080 };
      ids.scoped = await insert(STORE_SCREEN_NAMES.scoped, "web", 1, storesId, {
        reported,
        scope: { dashboardId: storesId, values: STORE_SCOPE },
      });
      ids.kiosk = await insert(
        STORE_SCREEN_NAMES.kiosk,
        "web",
        1,
        dashboardId,
        { reported },
      );
    }
    return {
      dashboardId,
      ...(storesId ? { storesId } : {}),
      ids,
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * The Stores dashboard: a shared filter "Store" over a published model of
 * a reference table of STORE_COUNT stores, and a revenue table by store
 * that follows it (so a screen's scope applies). Answers its id.
 */
async function seedStores(page: Page, workspaceId: string): Promise<string> {
  const ws = `/v1/workspaces/${workspaceId}`;
  const send = async <T>(path: string, data: unknown): Promise<T> => {
    const response = await page.request.post(`${ws}${path}`, {
      headers: { origin: ORIGIN },
      data,
    });
    expect(response.status(), await response.text()).toBe(200);
    return (await response.json()) as T;
  };
  const datasetId = await seedReferenceTable(page, workspaceId, {
    name: "Stores",
    key: "stores",
    fields: [
      { id: "store", name: "Store", type: "string", nullable: false },
      { id: "revenue", name: "Revenue", type: "decimal", nullable: false },
    ],
    rows: Array.from({ length: STORE_COUNT }, (_, index) => ({
      store: storeName(index + 1),
      revenue: `${(index + 1) * 10}.00`,
    })),
  });
  const { model } = await send<{ model: { id: string; version: number } }>(
    "/data/models",
    {
      name: "Store revenue",
      definition: {
        version: 1,
        datasets: [datasetId],
        relationships: [],
        dimensions: [
          { id: "store", name: "Store", datasetId, fieldId: "store" },
        ],
        measures: [
          {
            id: "revenue",
            name: "Revenue",
            kind: "aggregate",
            datasetId,
            aggregate: {
              id: "revenue",
              name: "Revenue",
              op: "sum",
              fieldId: "revenue",
            },
          },
        ],
      },
    },
  );
  await send(`/data/models/${model.id}/publish`, { version: model.version });
  const { dashboard } = await send<{ dashboard: { id: string } }>(
    "/dashboards",
    {
      name: "Stores",
      settings: {
        dataFilters: [
          {
            id: "store",
            name: "Store",
            type: "string",
            mode: "values",
            mappings: [{ modelId: model.id, dimensionId: "store" }],
            defaultValue: null,
          },
        ],
      },
      slides: [
        {
          widgets: [
            {
              type: "measure",
              x: 0,
              y: 0,
              w: 6,
              h: 4,
              title: "Revenue",
              binding: {
                modelId: model.id,
                measureIds: ["revenue"],
                groupBy: ["store"],
                exclusions: [],
              },
              options: { view: "table", limit: 10 },
            },
          ],
        },
      ],
    },
  );
  return dashboard.id;
}
