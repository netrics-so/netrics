import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { dataDe } from "../apps/web/src/messages/data/de.ts";
import { dataEn } from "../apps/web/src/messages/data/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { FIXTURE_SECRETS } from "../packages/connectors/src/custom-api/testing/fixture-server.ts";
import { formatMessage } from "../packages/domain/src/i18n/message-format.ts";
import { CUSTOM_API_ORIGIN } from "./support/custom-api-origin.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { runCustomApiSync } from "./support/run-sync.ts";
import { startWorkspace } from "./support/session.ts";
import { ownerUrl } from "./support/store-template.ts";

// Which streams a connection syncs (#964), in English and German: a custom
// API connection with two streams; a member turns one off on the
// connection's page, sees the dashboard that reads it in the confirmation,
// and confirms. The next sync does not fetch it, and the dashboard's tile
// still shows its stored rows with a "not synced" note. Turned on again,
// the note goes. Syncs run in this process (the journeys' API has no
// worker) against the local fixture server.

const datasetsText = (locale: Locale) =>
  ((locale === "de" ? workspaceDe : workspaceEn) as typeof workspaceEn)
    .connections.datasets;
const dashboardText = (locale: Locale) =>
  ((locale === "de" ? dataDe : dataEn) as typeof dataEn).data.dashboard;

function shopDocument() {
  return {
    schemaVersion: 1,
    name: "Shop API",
    environments: [
      { id: "production", name: "Production", baseUrl: CUSTOM_API_ORIGIN },
    ],
    variables: [],
    auth: { type: "bearer" },
    defaults: { refreshMinutes: 60, timeZone: "UTC" },
    streams: [
      {
        key: "daily_stats",
        name: "Daily stats",
        request: {
          path: "/builder/stats",
          query: { from: "{{window.start}}", to: "{{window.end}}" },
        },
        pagination: {
          type: "cursor",
          cursorPath: "meta.next",
          param: "cursor",
        },
        records: "data",
        fields: [
          {
            id: "date",
            name: "Date",
            path: "date",
            type: "date",
            nullable: false,
          },
          { id: "orders", name: "Orders", path: "orders", type: "integer" },
        ],
        keyFields: ["date"],
        mode: "upsert",
        reportingField: "date",
        window: {
          type: "date",
          stepDays: 31,
          lookbackDays: 3,
          backfillDays: 30,
          paramFormat: "date",
        },
      },
      {
        key: "items",
        name: "Items",
        request: { path: "/items/pages" },
        pagination: {
          type: "page_number",
          param: "page",
          start: 1,
          sizeParam: "per_page",
          size: 10,
        },
        records: "data",
        fields: [
          {
            id: "id",
            name: "ID",
            path: "id",
            type: "integer",
            nullable: false,
          },
          { id: "name", name: "Name", path: "name", type: "string" },
        ],
        keyFields: ["id"],
        mode: "snapshot",
      },
    ],
  };
}

async function send(page: Page, method: string, path: string, data: unknown) {
  const response = await page.request.fetch(path, {
    method,
    headers: { origin: ORIGIN },
    data,
  });
  expect(response.status(), await response.text()).toBeLessThan(300);
  return response.json();
}

/** Generations stored for one of the connection's datasets. */
async function generations(connectionId: string, key: string) {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ count: number }[]>`
      select count(*)::int as count from data_generations g
      join data_datasets d on d.id = g.dataset_id
      where d.connection_id = ${connectionId} and d.key = ${key}`;
    return row!.count;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

test("a member turns a stream off and on, and widgets on it say it is not synced", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = datasetsText(locale);
  const tiles = dashboardText(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const ws = `/v1/workspaces/${workspaceId}`;

  // A custom API with two streams, connected and synced once.
  const definition = (await send(page, "POST", `${ws}/custom-api/definitions`, {
    document: shopDocument(),
  })) as { definition: { id: string } };
  const connected = (await send(
    page,
    "POST",
    `${ws}/custom-api/definitions/${definition.definition.id}/connections`,
    {
      name: "Shop API",
      environmentId: "production",
      credentials: { token: FIXTURE_SECRETS.token },
    },
  )) as { connection: { id: string } };
  const connectionId = connected.connection.id;
  await runCustomApiSync(workspaceId, connectionId, "connection.backfill");
  const listed = (await (
    await page.request.get(`${ws}/connections/${connectionId}/datasets`)
  ).json()) as { datasets: { key: string; sourceId: string | null }[] };
  const itemsId = listed.datasets.find((d) => d.key === "items")!.sourceId!;
  expect(itemsId).toBeTruthy();

  // A dashboard tile counting the items.
  const dashboard = (await send(page, "POST", `${ws}/dashboards`, {
    name: "Stream board",
    slides: [
      {
        widgets: [
          {
            type: "measure",
            x: 0,
            y: 0,
            w: 6,
            h: 4,
            title: "Items",
            binding: {
              table: { ref: itemsId },
              values: [{ op: "count" }],
              groupBy: [],
            },
            options: { view: "value", limit: 20 },
          },
        ],
      },
    ],
  })) as { dashboard: { id: string } };
  const dashboardUrl = `/workspaces/${workspaceId}/dashboards/${dashboard.dashboard.id}`;
  const tile = page.locator("article.sw-measure");
  await page.goto(dashboardUrl);
  await expect(tile.locator(".sw-measure-value")).toHaveText("25");
  await expect(tile.getByText(tiles.notSynced)).toHaveCount(0);

  // ── Turn the stream off: the confirmation names the dashboard ─────────
  const connectionUrl = `/workspaces/${workspaceId}/connections/${connectionId}`;
  await page.goto(connectionUrl);
  const card = page.locator("#datasets");
  await expect(
    card.getByRole("heading", { name: t.titleStreams }),
  ).toBeVisible();
  const items = card.getByRole("switch", { name: "Items" });
  await expect(items).toBeChecked();
  await items.click();
  const dialog = page.getByRole("dialog", {
    name: formatMessage(locale, t.confirmTitle, { name: "Items" }),
  });
  await expect(dialog.getByText("Stream board")).toBeVisible();
  // Cancel keeps it on.
  await dialog.getByRole("button", { name: t.cancel }).click();
  await expect(dialog).toHaveCount(0);
  await expect(items).toBeChecked();
  await items.click();
  await expect(dialog.getByText("Stream board")).toBeVisible();
  await dialog.getByRole("button", { name: t.confirm }).click();
  await expect(card.getByRole("status")).toHaveText(
    formatMessage(locale, t.turnedOff, { name: "Items" }),
  );
  await expect(items).not.toBeChecked();
  await expect(card.getByTestId("dataset-items")).toContainText(t.offWithData);
  // The last stream on cannot be turned off.
  await expect(
    card.getByRole("switch", { name: "Daily stats" }),
  ).toBeDisabled();

  // ── A sync skips it: no new generation of the items, stats synced ─────
  const itemsBefore = await generations(connectionId, "items");
  const statsBefore = await generations(connectionId, "daily_stats");
  await runCustomApiSync(workspaceId, connectionId);
  expect(await generations(connectionId, "items")).toBe(itemsBefore);
  expect(await generations(connectionId, "daily_stats")).toBeGreaterThan(
    statsBefore,
  );

  // ── The tile keeps its stored rows and says they are not synced ───────
  await page.goto(dashboardUrl);
  await expect(tile.locator(".sw-measure-value")).toHaveText("25");
  await expect(tile.getByText(tiles.notSynced)).toBeVisible();

  // ── On again: the note goes, and the next sync reads it ──────────────
  await page.goto(connectionUrl);
  await card.getByRole("switch", { name: "Items" }).click();
  await expect(card.getByRole("status")).toHaveText(
    formatMessage(locale, t.turnedOn, { name: "Items" }),
  );
  await expect(card.getByRole("switch", { name: "Items" })).toBeChecked();
  await runCustomApiSync(workspaceId, connectionId);
  expect(await generations(connectionId, "items")).toBeGreaterThan(itemsBefore);
  await page.goto(dashboardUrl);
  await expect(tile.locator(".sw-measure-value")).toHaveText("25");
  await expect(tile.getByText(tiles.notSynced)).toHaveCount(0);
});
