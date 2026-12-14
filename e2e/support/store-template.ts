import { createHash, randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import postgres from "postgres";
// API: the API itself, as screens reach it (not through the web app).
import { API, ORIGIN } from "./origin.ts";
import { ownerUrl } from "./owner-db.ts";

/** The owner connection of the journeys' database (owner-db.ts). */
export { ownerUrl };

type Json = Record<string, unknown>;

/** The template's downloads measure, and its name in the older version. */
const DOWNLOADS_MEASURE = "downloads";
export const OLD_MEASURE_NAME = "Downloads (v0)";

/**
 * The downloads measure's name in the model's published release, read past
 * the API: the definition screens and dashboards use until a publish.
 */
export async function publishedMeasureName(
  workspaceId: string,
  modelId: string,
): Promise<unknown> {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const [release] = await sql<{ definition: Json }[]>`
      select r.definition from data_model_releases r
      join data_models m on m.id = r.model_id and m.workspace_id = r.workspace_id
      where m.workspace_id = ${workspaceId} and m.id = ${modelId}
        and r.version = m.published_version`;
    return (release!.definition.measures as Json[]).find(
      (measure) => measure.id === DOWNLOADS_MEASURE,
    )?.name;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * A screen paired the way the TV app pairs (code, approve, poll), showing
 * `dashboardId`. Answers a reader of the dashboard the screen is served.
 */
export async function pairScreen(
  page: Page,
  workspaceId: string,
  input: { name: string; dashboardId: string },
): Promise<() => Promise<string | null>> {
  const created = await page.request.post(`${API}/v1/device/pairings`, {
    data: { platform: { os: "tvos", osVersion: "27.0" } },
  });
  expect(created.status(), await created.text()).toBe(200);
  const pairing = (await created.json()) as {
    pairingId: string;
    code: string;
    pollSecret: string;
  };
  const approved = await page.request.post(
    `/v1/workspaces/${workspaceId}/devices/approve`,
    {
      headers: { origin: ORIGIN },
      data: {
        code: pairing.code,
        name: input.name,
        dashboardId: input.dashboardId,
      },
    },
  );
  expect(approved.status(), await approved.text()).toBe(200);
  const polled = await page.request.post(`${API}/v1/device/pairings/poll`, {
    data: { pairingId: pairing.pairingId, pollSecret: pairing.pollSecret },
  });
  expect(polled.status(), await polled.text()).toBe(200);
  const { credentials } = (await polled.json()) as {
    credentials: { accessToken: string };
  };
  return async () => {
    const response = await page.request.get(
      `${API}/v1/device/dashboard?schema=3`,
      { headers: { authorization: `Bearer ${credentials.accessToken}` } },
    );
    expect(response.status(), await response.text()).toBe(200);
    const body = (await response.json()) as {
      dashboard: { id: string } | null;
    };
    return body.dashboard?.id ?? null;
  };
}
type Widget = Json & { title?: string | null };

/**
 * A store-template install for seeding, answered 200. Installs run one at a
 * time across workspaces and wait their turn (#604, #660), so a journey
 * installing while another one does waits instead of failing.
 */
async function installStores(
  page: Page,
  workspaceId: string,
  data: Json & { requestId: string },
) {
  const response = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboard-templates/stores`,
    // Past the install's lock wait (INSTALL_LOCK_TIMEOUT_MS, 60 s) and the
    // install itself; the request default is 30 s.
    { headers: { origin: ORIGIN }, data, timeout: 90_000 },
  );
  expect(response.status(), await response.text()).toBe(200);
  return response;
}

/**
 * An App portfolio install of two store connections ("Apple team", "Play
 * account"), plus a third connection it does not read yet ("Second Play"),
 * all stored as set up without network.
 */
export async function installWithConnections(
  page: Page,
  workspaceId: string,
  options: { name?: string } = {},
): Promise<{
  requestId: string;
  dashboardId: string;
  connections: Record<"apple" | "play" | "second", string>;
}> {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const add = async (connectorId: string, name: string) => {
      const [row] = await sql<{ id: string }[]>`
        insert into connections (workspace_id, connector_id, name, setup_pending)
        values (${workspaceId}, ${connectorId}, ${name}, false)
        returning id`;
      return row!.id;
    };
    const connections = {
      apple: await add("app-store-connect", "Apple team"),
      play: await add("google-play", "Play account"),
      second: await add("google-play", "Second Play"),
    };
    const requestId = randomUUID();
    const response = await installStores(page, workspaceId, {
      requestId,
      name: options.name ?? "App portfolio",
      connections: [connections.apple, connections.play],
      groups: [],
    });
    const { dashboardId } = (await response.json()) as { dashboardId: string };
    return { requestId, dashboardId, connections };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** The install's template records, detached or not, read past the API. */
export async function templateRecords(
  workspaceId: string,
  requestId: string,
): Promise<{ key: string; recordId: string; detached: boolean }[]> {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const rows = await sql<
      { key: string; record_id: string; detached: boolean }[]
    >`
      select key, record_id, detached_at is not null as detached
      from data_template_records
      where workspace_id = ${workspaceId} and request_id = ${requestId}
      order by key`;
    return rows.map((row) => ({
      key: row.key,
      recordId: row.record_id,
      detached: row.detached,
    }));
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * An App Store portfolio install with an update to offer, without network:
 * a store connection is stored as set up (no credentials are needed until
 * it syncs), the template is installed through the API, and the install is
 * then rewritten as if an older template version ("v0") had built two of
 * its records, which the current template now changes:
 *
 * - the downloads measure was OLD_MEASURE_NAME (the customer kept it): the
 *   template's rename arrives as a model draft;
 * - the proceeds widget was titled "Proceeds (v0)" (kept): a template change;
 * - the downloads widget was titled "Downloads (v0)" and the customer
 *   retitled it "My downloads": a conflict the customer decides.
 *
 * Older versions are what the records' `template_version` 0 says; the
 * install itself stays at the current version, as the schema requires.
 *
 * With `dashboard: false` only the measure differs: the dashboard record is
 * older but the same as the template's, so the update changes data only.
 */
export async function installWithUpdate(
  page: Page,
  workspaceId: string,
  options: { dashboard?: boolean; name?: string } = {},
): Promise<{ requestId: string; dashboardId: string; modelId: string }> {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const [connection] = await sql<{ id: string }[]>`
      insert into connections (workspace_id, connector_id, name, setup_pending)
      values (${workspaceId}, 'app-store-connect', 'Apple team', false)
      returning id`;
    const requestId = randomUUID();
    const response = await installStores(page, workspaceId, {
      requestId,
      name: options.name ?? "App portfolio",
      connections: [connection!.id],
      groups: [],
    });
    const installed = (await response.json()) as {
      dashboardId: string;
      models: { downloads: string };
    };
    const modelId = installed.models.downloads,
      dashboardId = installed.dashboardId;

    // The downloads measure, as v0 named it, in the original and the model.
    const rename = (definition: Json) => {
      const measure = (definition.measures as Json[]).find(
        (candidate) => candidate.id === DOWNLOADS_MEASURE,
      );
      expect(measure, `measure ${DOWNLOADS_MEASURE}`).toBeDefined();
      measure!.name = OLD_MEASURE_NAME;
      if (measure!.aggregate)
        measure!.aggregate = {
          ...(measure!.aggregate as Json),
          name: OLD_MEASURE_NAME,
        };
      return definition;
    };
    const [modelRecord] = await sql<{ original: { definition: Json } }[]>`
      select original from data_template_records
      where workspace_id = ${workspaceId} and request_id = ${requestId}
        and key = 'model:downloads'`;
    await sql`
      update data_template_records
      set template_version = 0,
          original = ${sql.json({ definition: rename(modelRecord!.original.definition) } as never)}
      where workspace_id = ${workspaceId} and request_id = ${requestId}
        and key = 'model:downloads'`;
    const [model] = await sql<
      { definition: Json; published_version: number }[]
    >`
      select definition, published_version from data_models
      where workspace_id = ${workspaceId} and id = ${modelId}`;
    const definition = sql.json(rename(model!.definition) as never);
    await sql`update data_models set definition = ${definition}
      where workspace_id = ${workspaceId} and id = ${modelId}`;
    await sql`update data_model_releases set definition = ${definition}
      where workspace_id = ${workspaceId} and model_id = ${modelId}
        and version = ${model!.published_version}`;

    if (options.dashboard === false) {
      await sql`
        update data_template_records set template_version = 0
        where workspace_id = ${workspaceId} and request_id = ${requestId}
          and key = 'dashboard:portfolio'`;
      return { requestId, dashboardId, modelId };
    }
    // The dashboard's widgets, as v0 titled them, and the customer's title.
    const [dashboardRecord] = await sql<
      {
        original: {
          request: Json & { slides: { widgets: Widget[] }[] };
          widgetKeys: string[];
        };
        widget_keys: Record<string, string>;
      }[]
    >`
      select original, widget_keys from data_template_records
      where workspace_id = ${workspaceId} and request_id = ${requestId}
        and key = 'dashboard:portfolio'`;
    const { request, widgetKeys } = dashboardRecord!.original;
    const widgets = request.slides.flatMap((slide) => slide.widgets);
    const retitle = (key: string, title: string) => {
      const widget = widgets[widgetKeys.indexOf(key)];
      expect(widget, key).toBeDefined();
      widget!.title = title;
    };
    retitle("widget:downloads", "Downloads (v0)");
    retitle("widget:proceeds", "Proceeds (v0)");
    await sql`
      update data_template_records
      set template_version = 0,
          original = ${sql.json({ request, widgetKeys } as never)}
      where workspace_id = ${workspaceId} and request_id = ${requestId}
        and key = 'dashboard:portfolio'`;
    const widgetId = (key: string) =>
      Object.entries(dashboardRecord!.widget_keys).find(
        ([, value]) => value === key,
      )![0];
    await sql`update dashboard_widgets set title = 'My downloads'
      where workspace_id = ${workspaceId} and id = ${widgetId("widget:downloads")}`;
    await sql`update dashboard_widgets set title = 'Proceeds (v0)'
      where workspace_id = ${workspaceId} and id = ${widgetId("widget:proceeds")}`;
    return { requestId, dashboardId, modelId };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

// A 1×1 PNG, stored as each app's icon: no fetch is needed.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

/**
 * Store connections stored as set up (no network) with `apps`, each with
 * its icon stored; answers the icon image of each app by name, and the
 * connections.
 */
export async function seedApps(
  workspaceId: string,
  apps: { connector: "apple" | "play"; id: string; name: string }[],
): Promise<{
  icons: Map<string, string>;
  connections: Record<"apple" | "play", string>;
}> {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const add = async (connectorId: string, name: string) => {
      const [row] = await sql<{ id: string }[]>`
        insert into connections (workspace_id, connector_id, name, setup_pending)
        values (${workspaceId}, ${connectorId}, ${name}, false)
        returning id`;
      return row!.id;
    };
    const connections = {
      apple: await add("app-store-connect", "Apple team"),
      play: await add("google-play", "Play account"),
    };
    const icons = new Map<string, string>();
    for (const app of apps) {
      const connectionId = connections[app.connector];
      await sql`insert into connection_resources
          (connection_id, workspace_id, resource_id, name, kind)
        values (${connectionId}, ${workspaceId}, ${app.id}, ${app.name}, 'app')`;
      const content = Buffer.concat([PNG, Buffer.from(app.id)]);
      const [image] = await sql<{ id: string }[]>`
        insert into workspace_images
          (workspace_id, name, content_type, bytes, width, height, sha256,
           content, origin, connection_id, resource_id)
        values (${workspaceId}, ${app.name + " icon"}, 'image/png',
          ${content.length}, 1, 1,
          ${createHash("sha256").update(content).digest("hex")}, ${content},
          'resource_icon', ${connectionId}, ${app.id})
        returning id`;
      icons.set(app.name, image!.id);
    }
    return { icons, connections };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * A Developer Portfolio install (#876) reading one Railway connection,
 * "Railway team", stored as set up without network, with one project
 * ("shop-prod"). Answers the install's request and dashboard.
 */
export async function installDeveloper(
  page: Page,
  workspaceId: string,
  options: { name?: string } = {},
): Promise<{ requestId: string; dashboardId: string; connectionId: string }> {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  let connectionId: string;
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into connections (workspace_id, connector_id, name, setup_pending)
      values (${workspaceId}, 'railway', 'Railway team', false)
      returning id`;
    connectionId = row!.id;
    await sql`insert into connection_resources
        (connection_id, workspace_id, resource_id, name, kind)
      values (${connectionId}, ${workspaceId}, 'rw-shop', 'shop-prod', 'project')`;
  } finally {
    await sql.end({ timeout: 5 });
  }
  const requestId = randomUUID();
  // As a store install: installs wait their turn (#604, #660).
  const response = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboard-templates/developer`,
    {
      headers: { origin: ORIGIN },
      data: {
        requestId,
        name: options.name ?? "Developer portfolio",
        connections: [connectionId],
      },
      timeout: 90_000,
    },
  );
  expect(response.status(), await response.text()).toBe(200);
  const { dashboardId } = (await response.json()) as { dashboardId: string };
  return { requestId, dashboardId, connectionId };
}

/**
 * Carries an install's offered update through as the update page does,
 * over the API: the plan applied (the template's side of every choice,
 * every proposed removal kept), its drafts published at the versions whose
 * impact was read, the dashboard's updated copy made and swapped onto the
 * original's screens. The original is then archived (11E). Answers the
 * original and the copy.
 */
export async function finishUpdate(
  page: Page,
  workspaceId: string,
  requestId: string,
): Promise<{ updateId: string; originalId: string; copyId: string }> {
  const stores = `/v1/workspaces/${workspaceId}/dashboard-templates/stores`;
  const send = async <T>(method: "GET" | "POST", path: string, data?: Json) => {
    const response = await page.request.fetch(`${stores}${path}`, {
      method,
      headers: { origin: ORIGIN },
      data,
      timeout: 90_000,
    });
    expect(response.status(), await response.text()).toBe(200);
    return (await response.json()) as T;
  };
  type Update = {
    id: string;
    dashboards: { key: string; originalId: string; copyId: string | null }[];
  };
  const plan = await send<{
    basis: string;
    records: { items: { ref: string; outcome: string }[] }[];
  }>("GET", `/installs/${requestId}/update`);
  const decisions = plan.records.flatMap((record) =>
    record.items.flatMap((item) =>
      item.outcome === "choose"
        ? [{ ref: item.ref, choice: "template" }]
        : item.outcome === "propose_removal"
          ? [{ ref: item.ref, choice: "keep" }]
          : [],
    ),
  );
  const applied = await send<Update>("POST", `/installs/${requestId}/update`, {
    basis: plan.basis,
    decisions,
  });
  const { versions } = await send<{ versions: Json[] }>(
    "GET",
    `/installs/${requestId}/updates/${applied.id}/impact`,
  );
  const published = await send<{ failed: Json | null }>(
    "POST",
    `/installs/${requestId}/updates/${applied.id}/publish`,
    { versions },
  );
  expect(published.failed, "a draft that did not publish").toBeNull();
  const [dashboard] = applied.dashboards;
  expect(dashboard, "the update's dashboard").toBeDefined();
  const key = encodeURIComponent(dashboard!.key);
  const copied = await send<Update>(
    "POST",
    `/updates/${applied.id}/dashboards/${key}/copy`,
    {},
  );
  await send("POST", `/updates/${applied.id}/dashboards/${key}/swap`);
  const copyId = copied.dashboards.find(
    (d) => d.key === dashboard!.key,
  )!.copyId!;
  return { updateId: applied.id, originalId: dashboard!.originalId, copyId };
}
