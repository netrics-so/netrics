import { createHash } from "node:crypto";

import { expect, type Page } from "@playwright/test";
import postgres from "postgres";

import { salesEu } from "../fixtures/journey.ts";
import type { Locale } from "../support/labels.ts";
import { API, ORIGIN } from "../support/origin.ts";
import { ownerUrl } from "../support/owner-db.ts";
import { releasePairings } from "../support/pairing.ts";
import { seedReferenceTable, startWorkspace } from "../support/session.ts";
import {
  finishUpdate,
  installDeveloper,
  installWithConnections,
  installWithUpdate,
} from "../support/store-template.ts";
import { becomeViewer } from "../support/viewer.ts";
import type { AreaSeed } from "./area-page.ts";

/**
 * The seeded workspace of the Build area's visual states (stage 3, spec
 * "Testing"): the same names and counts in every run, and every time it
 * writes fixed before `clock`, which a test pins the browser's clock to
 * (`page.clock.setFixedTime`), so a page words the same "5 minutes ago".
 *
 * What it seeds, each part only when asked (`options`), so a state pays
 * for what it shows:
 *
 * - Always: a project (`names.project`) and three dashboards, "Lobby"
 *   (changed 5 minutes before the clock), "Sales" (2 hours; a shared
 *   "Country" filter and a revenue table over a published model of the
 *   Sales EU reference table) and "Brand" (3 days; its own accent, or the
 *   seeded theme). `project: "filled"` (the default) puts every dashboard
 *   in the project; `"empty"` leaves them outside it. Either way the
 *   project is the active one, so "empty" is a project without dashboards
 *   in a workspace that has some.
 * - `screens`: five screens paired through the API as the TV app pairs:
 *   "Lobby TV" (online, Lobby), "Lobby entrance" (offline for 3 days,
 *   Lobby: Lobby is on two screens), "Sales iPad" (a handheld last opened
 *   an hour before, showing a fourth dashboard with a long name,
 *   `names.longDashboard`, made for it), a wall screen with a long name
 *   (`names.screenScoped`: online, Sales, fixed to the country DE) and
 *   "Old TV" (revoked, Brand). The two long names show how a list cuts
 *   or wraps them.
 * - `goals`: a demo source with a steady 1,200 visitors a day and three
 *   goals this month: "Visitors" (target 1,000: reached), "Visitor
 *   stretch" (3,000: running) and "Signups" (no data); and an Apple Ads
 *   source with €620 of ad spend in Germany today, the one day of the
 *   month it has (so the month's sum is the same whatever the date), for
 *   an amount goal with a filter: "Ad spend Germany" (€1,000 in EUR only,
 *   country DE: running).
 * - `theme`: a custom theme "Signal" (from netrics Dark), shown by Brand.
 * - `installs` (template installs, each through the API with its store
 *   connections stored as set up, no network):
 *   - "stores": an App portfolio (`names.installStores`) of two store
 *     connections, up to date;
 *   - "developer": a Developer portfolio of one Railway connection;
 *   - "update": an App portfolio (`names.installUpdate`) that offers an
 *     update, not started (the Templates row "Update available", the
 *     update's Review step: the dashboard's conflict and two measures the
 *     template no longer has, proposed for removal);
 *   - "updated": an App portfolio (`names.installUpdated`) whose update was
 *     carried through to the swap (support/store-template.ts finishUpdate),
 *     so its original dashboard is archived (`dashboards.archived`). The
 *     server names an archived original with the day of the swap ("…
 *     (archived <day>)") and refuses to rename it; the seed writes a fixed
 *     day into the name (`ARCHIVED_DAY`), and a state that shows it still
 *     masks it (build-page.ts maskArchivedName).
 * - `installApps` (with "stores"): the install's "Apple team" knows Focus
 *   (its icon stored, the Brand tile), Notes and Timer, its "Play
 *   account" Focus and Timer (named as on Apple: suggestions to link), and
 *   a Vercel source "Websites" has the projects focus.example and
 *   timer.example (named like two apps: suggested websites).
 * - `brandApp`: an App Store Connect connection (`names.brandConnection`)
 *   stored as set up, no network, with one app (`names.brandApp`) and its
 *   icon stored (a 64 px teal tile with a sun over a hill), fresh, so the
 *   Brand template offers the app and the icon is used without a fetch.
 * - `storeApps`: store sources for the App Portfolio's install wizard,
 *   stored as set up, no network, nothing installed: "Apple team" (App
 *   Store Connect, eight apps), "Play account" (Google Play, five apps,
 *   three named as on Apple: suggestions to link) and "Play studio"
 *   (Google Play, its setup unfinished). Thirteen apps: more than a
 *   dashboard has slides for.
 * - `role: "viewer"`: the signed-in account is made a viewer at the end.
 */
export type BuildSeedOptions = {
  locale?: Locale;
  project?: "filled" | "empty";
  screens?: boolean;
  goals?: boolean;
  theme?: boolean;
  /** Empty or missing: none. */
  installs?: readonly ("stores" | "developer" | "update" | "updated")[];
  /**
   * With `installs: ["stores"]`: the install's sources know apps, and a
   * Vercel source has website projects (its installed page's tabs).
   */
  installApps?: boolean;
  brandApp?: boolean;
  storeApps?: boolean;
  role?: "owner" | "viewer";
};

export type BuildWorkspace = AreaSeed & {
  projectId: string;
  /** Lobby is on two screens (with `screens`). */
  dashboards: {
    lobby: string;
    sales: string;
    brand: string;
    archived: string | null;
    /** The long-named dashboard the iPad shows (with `screens`). */
    long: string | null;
  };
  screens: {
    online: string;
    offline: string;
    handheld: string;
    scoped: string;
    revoked: string;
  } | null;
  goals: {
    reached: string;
    running: string;
    noData: string;
    amount: string;
  } | null;
  themeId: string | null;
  /**
   * Template installs by their request id (`…/installs/{requestId}`), not
   * dashboard ids. `update.installId` is the install's id in the API,
   * which is its request id (installs have no other); both are given as
   * the plan names them.
   */
  installs: {
    stores: string | null;
    developer: string | null;
    update: { installId: string; requestId: string } | null;
    updated: string | null;
  };
  names: Record<string, string>;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** The day an archived original's name carries, whatever day the seed runs. */
const ARCHIVED_DAY = "2026-12-20";

/** The seed's names in `locale`; nothing else in the seed differs by it. */
export function buildNames(locale: Locale = "en") {
  const de = locale === "de";
  return {
    project: de ? "Mobile Apps" : "Mobile apps",
    lobby: de ? "Empfang" : "Lobby",
    sales: de ? "Vertrieb" : "Sales",
    brand: de ? "Marke" : "Brand",
    model: de ? "Umsatz" : "Revenue",
    filter: de ? "Land" : "Country",
    theme: "Signal",
    screenOnline: de ? "Empfang TV" : "Lobby TV",
    screenOffline: de ? "Empfang Eingang" : "Lobby entrance",
    screenHandheld: de ? "Vertrieb iPad" : "Sales iPad",
    screenScoped: de
      ? "Vertrieb Wand am Nordeingang, zweiter Stock, neben den Besprechungsräumen"
      : "Sales wall by the north entrance, second floor, next to the meeting rooms",
    longDashboard: de
      ? "Quartalsumsatz nach Land, Region und Vertriebskanal für den Empfang"
      : "Quarterly revenue by country, region and sales channel for the lobby",
    screenRevoked: de ? "Alter TV" : "Old TV",
    source: de ? "Demo-Seiten" : "Demo sites",
    installStores: "App portfolio",
    installUpdate: de ? "Store-Apps" : "Store apps",
    installUpdated: de ? "Spiele" : "Games",
    installDeveloper: "Developer portfolio",
    goalReached: de ? "Besucher" : "Visitors",
    goalRunning: de ? "Besucher-Ziel" : "Visitor stretch",
    goalNoData: de ? "Anmeldungen" : "Signups",
    adsSource: de ? "Suchanzeigen" : "Search ads",
    goalAmount: de ? "Werbeausgaben Deutschland" : "Ad spend Germany",
    brandConnection: de ? "Apple-Team" : "Apple team",
    brandApp: de ? "Himmelsgarten" : "Sky Garden",
    storeApple: "Apple team",
    storePlay: "Play account",
    storePending: "Play studio",
  };
}

/** The brand app's icon: 64 × 64, a teal tile, a sun over a hill. */
const BRAND_ICON = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAABB0lEQVR42u3byw3CMBBF0SmCsqmBJmiLHoLYZEHiYAt/ZuZdS1PAPYskdmSzynV73LdIY71WtPBuENHD/4LIFt+EkDW+CiF7/CWCSnwRQRpALf6AIA2gGr8jAAAAAAAAAMDc2V7P00kNUIpejWEe42cimNf4WQjmOX4GgnmPH40AAAAB4kciAAAAAAAAwGsQAADYDLEd5kCEI7EQh6K98UIci498hljW8FoIyx7+C8JUwksQphb+Pbbql5SH+B1gxb+51eGnADMgvIRfAoyA8BZeBdADwmt4E8CIz9WwANkGAADUAT5LOh4AUYTDjRF5ACWEy5tj0vHZEZpuj0rHZ4Lodos8a/gblC7W7/NE7bsAAAAASUVORK5CYII=",
  "base64",
);

async function send<T>(
  page: Page,
  method: "POST" | "PATCH" | "PUT",
  path: string,
  data?: unknown,
): Promise<T> {
  const response = await page.request.fetch(path, {
    method,
    headers: { origin: ORIGIN },
    data,
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()) as T;
}

/**
 * A screen paired the way the TV app pairs (code, approve, poll; as
 * support/pairing.ts pairs one), on `platform`. Answers its id.
 */
async function pair(
  page: Page,
  workspaceId: string,
  input: {
    name: string;
    dashboardId: string;
    platform: "tvos" | "ipados";
  },
): Promise<string> {
  const created = await page.request.post(`${API}/v1/device/pairings`, {
    data: { platform: input.platform },
  });
  expect(created.status(), await created.text()).toBe(200);
  const pairing = (await created.json()) as {
    pairingId: string;
    code: string;
    pollSecret: string;
  };
  await send(page, "POST", `/v1/workspaces/${workspaceId}/devices/approve`, {
    code: pairing.code,
    name: input.name,
    dashboardId: input.dashboardId,
  });
  const polled = await page.request.post(`${API}/v1/device/pairings/poll`, {
    data: { pairingId: pairing.pairingId, pollSecret: pairing.pollSecret },
  });
  expect(polled.status(), await polled.text()).toBe(200);
  // The server allows 10 pairings per address in 10 minutes
  // (PAIRING_RATE_LIMIT), and every state and journey pairs from the same
  // one: the finished pairing is dated back out of that window, so a run
  // of many seeds is never refused.
  await releasePairings([pairing.pairingId]);
  return ((await polled.json()) as { device: { id: string } }).device.id;
}

/**
 * A new account and workspace signed in on `page` (its language
 * `options.locale`, English by default), seeded as described above.
 */
export async function seedBuildWorkspace(
  page: Page,
  options: BuildSeedOptions = {},
): Promise<BuildWorkspace> {
  const locale = options.locale ?? "en";
  const installs = new Set(options.installs ?? []);
  // Resolved first: a run without its own database fails before signing up.
  const url = ownerUrl();
  const { workspaceId } = await startWorkspace(page, locale);
  // A whole minute, so "5 minutes ago" never rounds differently.
  const clock = new Date(Math.floor(Date.now() / MINUTE) * MINUTE);
  const ago = (ms: number) => new Date(clock.getTime() - ms);
  const names = buildNames(locale);
  const ws = `/v1/workspaces/${workspaceId}`;

  const projectId = (
    await send<{ project: { id: string } }>(page, "POST", `${ws}/projects`, {
      name: names.project,
    })
  ).project.id;
  await send(page, "PATCH", `${ws}/active-project`, { projectId });
  const inProject = (options.project ?? "filled") === "filled";

  // The model Sales reads: revenue by country of Sales EU.
  const datasetId = await seedReferenceTable(page, workspaceId, salesEu);
  const model = (
    await send<{ model: { id: string; version: number } }>(
      page,
      "POST",
      `${ws}/data/models`,
      {
        name: names.model,
        definition: {
          version: 1,
          datasets: [datasetId],
          relationships: [],
          dimensions: [
            {
              id: "country",
              name: names.filter,
              datasetId,
              fieldId: "country",
            },
          ],
          measures: [
            {
              id: "revenue",
              name: names.model,
              kind: "aggregate",
              datasetId,
              aggregate: {
                id: "revenue",
                name: names.model,
                op: "sum",
                fieldId: "revenue",
              },
            },
          ],
        },
      },
    )
  ).model;
  await send(page, "POST", `${ws}/data/models/${model.id}/publish`, {
    version: model.version,
  });

  let themeId: string | null = null;
  if (options.theme) {
    themeId = (
      await send<{ theme: { id: string } }>(page, "POST", `${ws}/themes`, {
        name: names.theme,
        base: "netrics_dark",
      })
    ).theme.id;
  }

  const dashboard = async (data: Record<string, unknown>) =>
    (
      await send<{ dashboard: { id: string } }>(
        page,
        "POST",
        `${ws}/dashboards`,
        { projectId: inProject ? projectId : null, ...data },
      )
    ).dashboard.id;
  // A first slide with content on each, so a card's picture shows a
  // slide (text widgets: nothing random or dated in them).
  const textSlide = (heading: string, body: string) => [
    {
      widgets: [
        {
          type: "text",
          x: 0,
          y: 0,
          w: 12,
          h: 2,
          text: `# ${heading}`,
          options: { size: "heading" },
        },
        { type: "text", x: 0, y: 2, w: 6, h: 6, text: body },
        { type: "text", x: 6, y: 2, w: 6, h: 6, text: body },
      ],
    },
  ];
  const lobby = await dashboard({
    name: names.lobby,
    slides: textSlide(names.lobby, names.lobby),
  });
  const sales = await dashboard({
    name: names.sales,
    settings: {
      dataFilters: [
        {
          id: "country",
          name: names.filter,
          type: "string",
          mode: "values",
          mappings: [{ modelId: model.id, dimensionId: "country" }],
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
            title: names.model,
            binding: {
              modelId: model.id,
              measureIds: ["revenue"],
              groupBy: ["country"],
              exclusions: [],
            },
            options: { view: "table", limit: 10 },
          },
        ],
      },
    ],
  });
  const brand = await dashboard({
    name: names.brand,
    slides: textSlide(names.brand, names.brand),
    settings: themeId
      ? { themeId }
      : { themeBuiltin: "netrics_dark", accentColor: "#ff5a1f" },
  });

  let screens: BuildWorkspace["screens"] = null;
  let long: string | null = null;
  if (options.screens) {
    long = await dashboard({
      name: names.longDashboard,
      slides: textSlide(names.longDashboard, names.longDashboard),
    });
    const at = (name: string, dashboardId: string) =>
      pair(page, workspaceId, { name, dashboardId, platform: "tvos" });
    screens = {
      online: await at(names.screenOnline, lobby),
      offline: await at(names.screenOffline, lobby),
      handheld: await pair(page, workspaceId, {
        name: names.screenHandheld,
        dashboardId: long,
        platform: "ipados",
      }),
      scoped: await at(names.screenScoped, sales),
      revoked: await at(names.screenRevoked, brand),
    };
    await send(page, "PATCH", `${ws}/devices/${screens.scoped}`, {
      scope: { values: { country: { kind: "values", values: ["DE"] } } },
    });
    await send(page, "POST", `${ws}/devices/${screens.revoked}/revoke`);
  }

  let goals: BuildWorkspace["goals"] = null;
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    if (options.goals) {
      const [demo] = await sql<{ id: string }[]>`
        insert into connections
          (workspace_id, connector_id, name, setup_pending)
        values (${workspaceId}, 'demo', ${names.source}, false)
        returning id`;
      const connectionId = demo!.id;
      await sql`
        insert into connection_state (connection_id, workspace_id,
          backfilled_datasets, last_success_at, poll_interval_seconds,
          next_due_at)
        values (${connectionId}, ${workspaceId}, '{}'::jsonb,
          ${ago(10 * MINUTE)}, 31536000, now() + interval '10 years')`;
      await sql`
        insert into connection_resources (connection_id, workspace_id,
          resource_id, name, kind)
        values (${connectionId}, ${workspaceId}, 'site-1', 'example.test',
          'site')`;
      // The same value every day: "last" this month is 1,200 whatever the
      // day of the month.
      const today = Math.floor(clock.getTime() / DAY) * DAY;
      for (let offset = 0; offset <= 40; offset += 1)
        await sql`
          insert into observations
            (workspace_id, connection_id, metric_definition_id, dimensions,
             source_timestamp, value)
          select ${workspaceId}, ${connectionId}, m.id,
            ${sql.json({ resource: "site-1" })},
            ${new Date(today - offset * DAY)}, 1200
          from metric_definitions m
          where m.connector_id = 'demo' and m.key = 'demo.visitors'`;
      // Signups have no observations: the metric's own aggregation (a
      // sum), with nothing to add up.
      const goal = async (
        name: string,
        metricKey: string,
        aggregation: "last" | undefined,
        target: number,
      ) =>
        (
          await send<{ goal: { id: string } }>(page, "POST", `${ws}/goals`, {
            name,
            connectionId,
            metricKey,
            aggregation,
            period: "this_month",
            target,
          })
        ).goal.id;
      // The amount goal's source: Apple Ads with one day of spend, today
      // (the seed's day), so the month's sum is that day's whatever the
      // date.
      const [ads] = await sql<{ id: string }[]>`
        insert into connections
          (workspace_id, connector_id, name, setup_pending)
        values (${workspaceId}, 'apple-ads', ${names.adsSource}, false)
        returning id`;
      const adsId = ads!.id;
      await sql`
        insert into connection_state (connection_id, workspace_id,
          backfilled_datasets, last_success_at, poll_interval_seconds,
          next_due_at)
        values (${adsId}, ${workspaceId}, '{}'::jsonb,
          ${ago(10 * MINUTE)}, 31536000, now() + interval '10 years')`;
      await sql`
        insert into observations
          (workspace_id, connection_id, metric_definition_id, dimensions,
           source_timestamp, value)
        select ${workspaceId}, ${adsId}, m.id,
          ${sql.json({ resource: "app-1", campaign: "c-1", country: "DE", currency: "EUR" })},
          ${new Date(today)}, 62000
        from metric_definitions m
        where m.connector_id = 'apple-ads' and m.key = 'apple_ads.spend'`;
      const amount = (
        await send<{ goal: { id: string } }>(page, "POST", `${ws}/goals`, {
          name: names.goalAmount,
          connectionId: adsId,
          metricKey: "apple_ads.spend",
          aggregation: "sum",
          period: "this_month",
          dimensions: { country: "DE", currency: "EUR" },
          // €1,000 in cents.
          target: 100_000,
        })
      ).goal.id;
      goals = {
        reached: await goal(names.goalReached, "demo.visitors", "last", 1_000),
        running: await goal(names.goalRunning, "demo.visitors", "last", 3_000),
        noData: await goal(names.goalNoData, "demo.signups", undefined, 500),
        amount,
      };
    }

    const result: BuildWorkspace["installs"] = {
      stores: null,
      developer: null,
      update: null,
      updated: null,
    };
    let archived: string | null = null;
    if (installs.has("stores")) {
      const stores = await installWithConnections(page, workspaceId, {
        name: names.installStores,
      });
      result.stores = stores.requestId;
      if (options.installApps) {
        const app = (connectionId: string, id: string, name: string) =>
          sql`insert into connection_resources
              (connection_id, workspace_id, resource_id, name, kind)
            values (${connectionId}, ${workspaceId}, ${id}, ${name}, 'app')`;
        await app(stores.connections.apple, "1001", "Focus");
        await app(stores.connections.apple, "1002", "Notes");
        await app(stores.connections.apple, "1003", "Timer");
        await app(stores.connections.play, "com.example.focus", "Focus");
        await app(stores.connections.play, "com.example.timer", "Timer");
        const [vercel] = await sql<{ id: string }[]>`
          insert into connections
            (workspace_id, connector_id, name, setup_pending, created_at)
          values (${workspaceId}, 'vercel', 'Websites', false, ${ago(7 * DAY)})
          returning id`;
        for (const [id, name] of [
          ["prj_focus", "focus.example"],
          ["prj_timer", "timer.example"],
        ] as const)
          await sql`insert into connection_resources
              (connection_id, workspace_id, resource_id, name, kind)
            values (${vercel!.id}, ${workspaceId}, ${id}, ${name}, 'project')`;
        await sql`insert into workspace_images
            (workspace_id, name, content_type, bytes, width, height, sha256,
             content, origin, connection_id, resource_id)
          values (${workspaceId}, 'Focus icon', 'image/png',
            ${BRAND_ICON.length}, 64, 64,
            ${createHash("sha256").update(BRAND_ICON).digest("hex")},
            ${BRAND_ICON}, 'resource_icon', ${stores.connections.apple},
            '1001')`;
      }
    }
    if (installs.has("developer"))
      result.developer = (
        await installDeveloper(page, workspaceId, {
          name: names.installDeveloper,
        })
      ).requestId;
    if (installs.has("update")) {
      const { requestId } = await installWithUpdate(page, workspaceId, {
        name: names.installUpdate,
        removals: true,
      });
      result.update = { installId: requestId, requestId };
    }
    if (installs.has("updated")) {
      const { requestId } = await installWithUpdate(page, workspaceId, {
        name: names.installUpdated,
      });
      archived = (await finishUpdate(page, workspaceId, requestId)).originalId;
      result.updated = requestId;
    }

    // Fixed times before the clock. The installs' dashboards and every
    // other row first, then the three named ones.
    await sql`
      update dashboards set updated_at = ${ago(5 * DAY)},
        created_at = ${ago(30 * DAY)}
      where workspace_id = ${workspaceId}`;
    for (const [id, minutes] of [
      [lobby, 5 * MINUTE],
      [sales, 2 * HOUR],
      [brand, 3 * DAY],
    ] as const)
      await sql`update dashboards set updated_at = ${ago(minutes)}
        where workspace_id = ${workspaceId} and id = ${id}`;
    // The server names the original with the day of the swap, "… (archived
    // 2026-12-14)"; the day is the seed's own, so the name's width (and
    // with it whether the header's actions fit beside it) does not depend
    // on the day the seed runs.
    if (archived)
      await sql`update dashboards set archived_at = ${ago(1 * DAY)},
          name = regexp_replace(name, '\\d{4}-\\d{2}-\\d{2}\\)$',
            ${ARCHIVED_DAY} || ')')
        where workspace_id = ${workspaceId} and id = ${archived}`;
    if (inProject)
      await sql`update dashboards set project_id = ${projectId}
        where workspace_id = ${workspaceId}`;
    await sql`update projects set created_at = ${ago(30 * DAY)}
      where workspace_id = ${workspaceId}`;
    await sql`update workspace_themes
      set created_at = ${ago(20 * DAY)}, updated_at = ${ago(4 * DAY)}
      where workspace_id = ${workspaceId}`;
    await sql`update goals
      set created_at = ${ago(10 * DAY)}, updated_at = ${ago(1 * DAY)}
      where workspace_id = ${workspaceId}`;
    if (screens) {
      // Heartbeats as the app sends them, `seen` before the clock.
      const device = async (
        id: string,
        seen: number,
        screen: Record<string, unknown>,
      ) => {
        await sql`update devices set created_at = ${ago(14 * DAY)},
            last_seen_at = ${ago(seen)}, last_heartbeat_at = ${ago(seen)},
            app_version = '1.4.0', uptime_seconds = 86400,
            screen = ${sql.json(screen as never)}
          where workspace_id = ${workspaceId} and id = ${id}`;
      };
      const tv = { width: 1920, height: 1080, scale: 2, mode: "screen" };
      await device(screens.online, 1 * MINUTE, tv);
      await device(screens.offline, 3 * DAY, tv);
      await device(screens.handheld, 1 * HOUR, {
        width: 1180,
        height: 820,
        scale: 2,
        mode: "screen",
      });
      await device(screens.scoped, 2 * MINUTE, tv);
      await device(screens.revoked, 20 * DAY, tv);
      await sql`update devices set revoked_at = ${ago(2 * DAY)}
        where workspace_id = ${workspaceId} and id = ${screens.revoked}`;
    }

    if (options.brandApp) {
      const [apple] = await sql<{ id: string }[]>`
        insert into connections
          (workspace_id, connector_id, name, setup_pending)
        values (${workspaceId}, 'app-store-connect', ${names.brandConnection},
          false)
        returning id`;
      await sql`insert into connection_resources
          (connection_id, workspace_id, resource_id, name, kind)
        values (${apple!.id}, ${workspaceId}, '2001', ${names.brandApp},
          'app')`;
      await sql`
        insert into workspace_images
          (workspace_id, name, content_type, bytes, width, height, sha256,
           content, origin, connection_id, resource_id)
        values (${workspaceId}, ${names.brandApp + " icon"}, 'image/png',
          ${BRAND_ICON.length}, 64, 64,
          ${createHash("sha256").update(BRAND_ICON).digest("hex")},
          ${BRAND_ICON}, 'resource_icon', ${apple!.id}, '2001')`;
    }

    if (options.storeApps) {
      const source = async (
        connectorId: string,
        name: string,
        pending: boolean,
        apps: readonly (readonly [string, string])[],
      ) => {
        const [row] = await sql<{ id: string }[]>`
          insert into connections
            (workspace_id, connector_id, name, setup_pending, created_at)
          values (${workspaceId}, ${connectorId}, ${name}, ${pending},
            ${ago(7 * DAY)})
          returning id`;
        for (const [id, app] of apps)
          await sql`insert into connection_resources
              (connection_id, workspace_id, resource_id, name, kind)
            values (${row!.id}, ${workspaceId}, ${id}, ${app}, 'app')`;
      };
      await source("app-store-connect", names.storeApple, false, [
        ["3001", "Focus"],
        ["3002", "Notes"],
        ["3003", "Timer"],
        ["3004", "Habits"],
        ["3005", "Journal"],
        ["3006", "Budget"],
        ["3007", "Weather"],
        ["3008", "Recipes"],
      ]);
      await source("google-play", names.storePlay, false, [
        ["com.example.focus", "Focus"],
        ["com.example.timer", "Timer"],
        ["com.example.habits", "Habits"],
        ["com.example.sleep", "Sleep"],
        ["com.example.steps", "Steps"],
      ]);
      await source("google-play", names.storePending, true, []);
    }

    if (options.role === "viewer") await becomeViewer(workspaceId);

    return {
      workspaceId,
      clock,
      projectId,
      dashboards: { lobby, sales, brand, archived, long },
      screens,
      goals,
      themeId,
      installs: result,
      names,
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}
